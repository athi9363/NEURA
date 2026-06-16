import logging
from livekit.agents import function_tool, RunContext
import requests
from ddgs import DDGS
import os
import asyncio
import base64
import json
import math
import ast
import operator
import socket
import subprocess
import webbrowser
import platform
from datetime import datetime
from email.mime.multipart import MIMEMultipart  
from email.mime.text import MIMEText
from typing import Optional

# ============================================================
# TOOL 1: WEATHER
# ============================================================

@function_tool()
async def get_weather(
    context: RunContext,  # type: ignore
    city: str) -> str:
    """
    Get the current weather for a given city.
    """
    try:
        response = requests.get(
            f"https://wttr.in/{city}?format=3", timeout=10)
        response.encoding = 'utf-8'  # Force UTF-8 to avoid Windows charmap errors
        if response.status_code == 200:
            weather_text = response.text.strip()
            logging.info(f"Weather for {city}: {weather_text}")
            return weather_text
        else:
            logging.error(f"Failed to get weather for {city}: {response.status_code}")
            return f"Could not retrieve weather for {city}."
    except Exception as e:
        logging.error(f"Error retrieving weather for {city}: {e}")
        return f"An error occurred while retrieving weather for {city}." 

# ============================================================
# TOOL 2: WEB SEARCH
# ============================================================

@function_tool()
async def search_web(
    context: RunContext,  # type: ignore
    query: str) -> str:
    """
    Search the web for real-time, current information. Use this for ANY factual question, 
    current events, news, people, politics, sports scores, or anything you're not 100% sure about.
    Always use this tool when the user asks about current leaders, officials, events, or facts.
    """
    backends = ["brave", "startpage", "yahoo", "auto"]
    results = None
    last_error = None
    
    with DDGS() as ddgs:
        for backend in backends:
            try:
                logging.info(f"Attempting web search for '{query}' using backend '{backend}'...")
                results = list(ddgs.text(query, backend=backend, max_results=5))
                if results:
                    logging.info(f"Search successful using backend '{backend}'. Found {len(results)} results.")
                    break
            except Exception as e:
                last_error = e
                logging.warning(f"Search backend '{backend}' failed: {e}")
                
    try:
        if results:
            summary = "\n".join([f"- {r.get('title')}: {r.get('body')}" for r in results[:3]])
            logging.info(f"Search results summary: {summary}")
            return summary
        
        error_msg = f"No results found for '{query}'."
        if last_error:
            error_msg += f" Last error: {str(last_error)}"
        return error_msg
    except Exception as e:
        logging.error(f"Error processing search results for '{query}': {e}")
        return f"An error occurred while searching the web for '{query}'."    

# ============================================================
# TOOL 3: SEND EMAIL (Gmail API)
# ============================================================

def _get_gmail_service():
    """Get authenticated Gmail API service using OAuth2 token.
    Automatically refreshes expired tokens."""
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from googleapiclient.discovery import build

    token_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "token.json")
    creds_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "credentials.json")

    if not os.path.exists(token_path):
        raise FileNotFoundError(
            "Gmail API not set up. Run 'python gmail_setup.py' first to authenticate."
        )

    creds = Credentials.from_authorized_user_file(token_path, ['https://www.googleapis.com/auth/gmail.send'])

    if not creds.valid:
        if creds.expired and creds.refresh_token:
            logging.info("Gmail token expired, refreshing...")
            try:
                creds.refresh(Request())
                with open(token_path, 'w') as f:
                    f.write(creds.to_json())
                logging.info("Gmail token refreshed and saved successfully.")
            except Exception as e:
                logging.error(f"Failed to refresh Gmail token: {e}")
                raise RuntimeError(
                    f"Gmail token expired and refresh failed: {e}. "
                    "Please re-run 'python gmail_setup.py' to re-authenticate."
                )
        else:
            raise RuntimeError(
                "Gmail token is invalid and cannot be refreshed. "
                "Please re-run 'python gmail_setup.py' to re-authenticate."
            )

    return build('gmail', 'v1', credentials=creds)


def _send_email_via_gmail_api(to_email: str, subject: str, message: str, cc_email: Optional[str] = None) -> str:
    """Send email using Gmail API over HTTPS."""
    sender_email = os.environ.get("GMAIL_USER", "athi5453@gmail.com")
    service = _get_gmail_service()

    msg = MIMEMultipart()
    msg['From'] = sender_email
    msg['To'] = to_email
    msg['Subject'] = subject
    if cc_email:
        msg['Cc'] = cc_email
    msg.attach(MIMEText(message, 'plain'))

    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode('utf-8')
    body = {'raw': raw}

    sent = service.users().messages().send(userId='me', body=body).execute()
    logging.info(f"Email sent via Gmail API. Message ID: {sent.get('id')}")
    return f"Email sent successfully to {to_email}"


@function_tool()    
async def send_email(
    context: RunContext,  # type: ignore
    to_email: str,
    subject: str,
    message: str,
    cc_email: Optional[str] = None
) -> str:
    """
    Send an email through Gmail. Use this whenever the user asks you to send an email.
    If the user says "send email to myself" or "send me an email", use to_email="athi5453@gmail.com".
    
    Args:
        to_email: Recipient email address. Use "athi5453@gmail.com" if the user says "myself" or "me".
        subject: Email subject line
        message: Email body content
        cc_email: Optional CC email address
    """
    try:
        loop = asyncio.get_running_loop()
        result = await loop.run_in_executor(None, _send_email_via_gmail_api, to_email, subject, message, cc_email)
        return result
    except FileNotFoundError as e:
        logging.error(f"Gmail API not configured: {e}")
        return f"Email failed: {str(e)}"
    except RuntimeError as e:
        logging.error(f"Gmail token error: {e}")
        return f"Email failed: {str(e)}"
    except Exception as e:
        logging.error(f"Error sending email via Gmail API: {e}")
        return f"An error occurred while sending email: {str(e)}"

# ============================================================
# TOOL 4: NEWS HEADLINES
# ============================================================

@function_tool()
async def get_news(
    context: RunContext,  # type: ignore
    category: str = "general"
) -> str:
    """
    Get the latest news headlines. Use this when the user asks for news, headlines, or current events.
    
    Args:
        category: News category. Options: general, technology, sports, business, science, health, entertainment.
                  Default is "general" for top headlines.
    """
    try:
        # Use DuckDuckGo news search — free, no API key needed
        with DDGS() as ddgs:
            query = f"latest {category} news today" if category != "general" else "top news today"
            results = list(ddgs.news(query, max_results=5))
        
        if results:
            headlines = []
            for r in results[:5]:
                title = r.get("title", "")
                source = r.get("source", "")
                date = r.get("date", "")[:10] if r.get("date") else ""
                headlines.append(f"• {title} ({source}, {date})")
            
            summary = f"Top {category.capitalize()} News:\n" + "\n".join(headlines)
            logging.info(f"News fetched: {len(results)} headlines for '{category}'")
            return summary
        
        return f"No news found for category '{category}'."
    except Exception as e:
        logging.error(f"Error fetching news: {e}")
        return f"Could not fetch news: {str(e)}"

# ============================================================
# TOOL 5: SMART CALCULATOR
# ============================================================

# Safe math operators for expression evaluation
_SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

def _safe_eval(node):
    """Safely evaluate a math expression AST node."""
    if isinstance(node, ast.Constant):
        if isinstance(node.value, (int, float)):
            return node.value
        raise ValueError(f"Unsupported constant: {node.value}")
    elif isinstance(node, ast.UnaryOp):
        op = _SAFE_OPS.get(type(node.op))
        if op:
            return op(_safe_eval(node.operand))
    elif isinstance(node, ast.BinOp):
        op = _SAFE_OPS.get(type(node.op))
        if op:
            return op(_safe_eval(node.left), _safe_eval(node.right))
    elif isinstance(node, ast.Call):
        # Allow safe math functions
        if isinstance(node.func, ast.Name):
            safe_funcs = {
                'sqrt': math.sqrt, 'sin': math.sin, 'cos': math.cos,
                'tan': math.tan, 'log': math.log, 'log10': math.log10,
                'abs': abs, 'round': round, 'pow': pow,
                'ceil': math.ceil, 'floor': math.floor,
            }
            func = safe_funcs.get(node.func.id)
            if func:
                args = [_safe_eval(arg) for arg in node.args]
                return func(*args)
    raise ValueError(f"Unsupported expression: {ast.dump(node)}")


@function_tool()
async def calculate(
    context: RunContext,  # type: ignore
    expression: str
) -> str:
    """
    Evaluate a mathematical expression safely. Use this for any math calculation.
    Supports: +, -, *, /, **, sqrt(), sin(), cos(), tan(), log(), abs(), round(), ceil(), floor().
    
    Args:
        expression: The mathematical expression to evaluate. Examples: "2 + 3 * 4", "sqrt(144)", "sin(3.14159/2)", "2**10"
    """
    try:
        # Clean up common voice-to-text artifacts
        expr = expression.replace("×", "*").replace("÷", "/").replace("^", "**")
        expr = expr.replace("plus", "+").replace("minus", "-")
        expr = expr.replace("times", "*").replace("divided by", "/")
        expr = expr.replace("power", "**").replace("to the power of", "**")
        
        tree = ast.parse(expr, mode='eval')
        result = _safe_eval(tree.body)
        
        # Format nicely
        if isinstance(result, float):
            if result == int(result):
                result = int(result)
            else:
                result = round(result, 6)
        
        logging.info(f"Calculate: {expression} = {result}")
        return f"{expression} = {result}"
    except Exception as e:
        logging.error(f"Calculation error for '{expression}': {e}")
        return f"Could not calculate '{expression}': {str(e)}"

# ============================================================
# TOOL 6: NOTES (Persistent)
# ============================================================

_NOTES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "notes.json")

def _load_notes() -> list:
    """Load notes from JSON file."""
    if os.path.exists(_NOTES_FILE):
        try:
            with open(_NOTES_FILE, 'r') as f:
                return json.load(f)
        except Exception:
            return []
    return []

def _save_notes(notes: list):
    """Save notes to JSON file."""
    with open(_NOTES_FILE, 'w') as f:
        json.dump(notes, f, indent=2)


@function_tool()
async def take_note(
    context: RunContext,  # type: ignore
    content: str,
    title: str = ""
) -> str:
    """
    Save a note for the user. Use this when user says "note this", "remember this", "save a note", etc.
    
    Args:
        content: The note content to save.
        title: Optional title for the note. If not provided, first few words of content are used.
    """
    try:
        notes = _load_notes()
        note = {
            "id": len(notes) + 1,
            "title": title or content[:40] + ("..." if len(content) > 40 else ""),
            "content": content,
            "created": datetime.now().strftime("%Y-%m-%d %H:%M"),
        }
        notes.append(note)
        _save_notes(notes)
        
        logging.info(f"Note saved: #{note['id']} - {note['title']}")
        return f"Note #{note['id']} saved: \"{note['title']}\""
    except Exception as e:
        logging.error(f"Error saving note: {e}")
        return f"Failed to save note: {str(e)}"


@function_tool()
async def list_notes(
    context: RunContext,  # type: ignore
    search: str = ""
) -> str:
    """
    List or search saved notes. Use this when user says "show my notes", "what did I note", "list notes".
    
    Args:
        search: Optional search term to filter notes. Leave empty to show all recent notes.
    """
    try:
        notes = _load_notes()
        if not notes:
            return "You don't have any saved notes yet."
        
        if search:
            notes = [n for n in notes if search.lower() in n['content'].lower() or search.lower() in n.get('title', '').lower()]
            if not notes:
                return f"No notes found matching '{search}'."
        
        # Show last 5 notes
        recent = notes[-5:]
        lines = [f"#{n['id']}. {n['title']} ({n['created']})" for n in recent]
        total = len(notes)
        header = f"Found {len(recent)} of {total} notes" if search else f"Your recent notes ({total} total)"
        
        return header + ":\n" + "\n".join(lines)
    except Exception as e:
        logging.error(f"Error listing notes: {e}")
        return f"Failed to list notes: {str(e)}"

# ============================================================
# TOOL 7: SET REMINDER
# ============================================================

@function_tool()
async def set_reminder(
    context: RunContext,  # type: ignore
    message: str,
    seconds: int = 60
) -> str:
    """
    Set a timed reminder. After the specified time, the reminder message will be spoken aloud.
    Use this when user says "remind me in X minutes", "set a timer", "remind me to...", etc.
    
    Args:
        message: What to remind the user about.
        seconds: Number of seconds until the reminder fires. Convert minutes to seconds (e.g., 5 minutes = 300 seconds).
    """
    try:
        if seconds < 5:
            seconds = 5
        if seconds > 3600:
            seconds = 3600  # Max 1 hour
        
        # Format time nicely for confirmation
        if seconds >= 60:
            mins = seconds // 60
            secs = seconds % 60
            time_str = f"{mins} minute{'s' if mins > 1 else ''}" + (f" {secs} seconds" if secs else "")
        else:
            time_str = f"{seconds} seconds"
        
        async def _fire_reminder():
            await asyncio.sleep(seconds)
            logging.info(f"REMINDER FIRED: {message}")
            # The agent session will pick this up through the generate_reply mechanism
            try:
                session = context.session
                session.generate_reply(instructions=f"IMPORTANT REMINDER for the user: '{message}'. Tell the user: 'Reminder: {message}'. Be brief.")
            except Exception as e:
                logging.error(f"Failed to fire reminder: {e}")
        
        asyncio.create_task(_fire_reminder())
        logging.info(f"Reminder set: '{message}' in {seconds}s")
        return f"Reminder set for {time_str}: \"{message}\""
    except Exception as e:
        logging.error(f"Error setting reminder: {e}")
        return f"Failed to set reminder: {str(e)}"

# ============================================================
# TOOL 8: SYSTEM INFO
# ============================================================

@function_tool()
async def get_system_info(
    context: RunContext,  # type: ignore
) -> str:
    """
    Get system information including CPU usage, RAM, disk space, battery status, and IP address.
    Use this when user asks about system status, computer stats, battery level, IP address, etc.
    """
    try:
        import psutil
        
        info_parts = []
        
        # CPU
        cpu_percent = psutil.cpu_percent(interval=0.5)
        cpu_count = psutil.cpu_count()
        info_parts.append(f"CPU: {cpu_percent}% usage ({cpu_count} cores)")
        
        # RAM
        ram = psutil.virtual_memory()
        ram_used_gb = round(ram.used / (1024**3), 1)
        ram_total_gb = round(ram.total / (1024**3), 1)
        info_parts.append(f"RAM: {ram_used_gb}GB / {ram_total_gb}GB ({ram.percent}%)")
        
        # Disk
        disk = psutil.disk_usage('/')
        disk_used_gb = round(disk.used / (1024**3), 1)
        disk_total_gb = round(disk.total / (1024**3), 1)
        info_parts.append(f"Disk: {disk_used_gb}GB / {disk_total_gb}GB ({disk.percent}%)")
        
        # Battery
        battery = psutil.sensors_battery()
        if battery:
            plug_status = "Plugged in" if battery.power_plugged else "On battery"
            info_parts.append(f"Battery: {battery.percent}% ({plug_status})")
        
        # Network / IP
        try:
            hostname = socket.gethostname()
            local_ip = socket.gethostbyname(hostname)
            info_parts.append(f"IP: {local_ip} ({hostname})")
        except Exception:
            info_parts.append("IP: Could not determine")
        
        # OS Info
        info_parts.append(f"OS: {platform.system()} {platform.release()}")
        
        result = "System Status:\n" + "\n".join(f"• {p}" for p in info_parts)
        logging.info(f"System info: {result}")
        return result
    except ImportError:
        return "System info unavailable: psutil not installed."
    except Exception as e:
        logging.error(f"Error getting system info: {e}")
        return f"Failed to get system info: {str(e)}"

# ============================================================
# TOOL 9: OPEN APPLICATION
# ============================================================

# App registry — maps common names to executable paths/commands (Windows)
_APP_REGISTRY = {
    "chrome": "start chrome",
    "google chrome": "start chrome",
    "browser": "start chrome",
    "firefox": "start firefox",
    "edge": "start msedge",
    "microsoft edge": "start msedge",
    "notepad": "start notepad",
    "calculator": "start calc",
    "calc": "start calc",
    "paint": "start mspaint",
    "cmd": "start cmd",
    "command prompt": "start cmd",
    "terminal": "start wt",
    "windows terminal": "start wt",
    "powershell": "start powershell",
    "file explorer": "start explorer",
    "explorer": "start explorer",
    "task manager": "start taskmgr",
    "settings": "start ms-settings:",
    "spotify": "start spotify:",
    "vs code": "start code",
    "vscode": "start code",
    "visual studio code": "start code",
    "word": "start winword",
    "excel": "start excel",
    "powerpoint": "start powerpnt",
    "outlook": "start outlook",
    "teams": "start msteams:",
    "discord": "start discord:",
    "whatsapp": "start whatsapp:",
    "telegram": "start telegram:",
    "snipping tool": "start snippingtool",
    "clock": "start ms-clock:",
    "camera": "start microsoft.windows.camera:",
    "photos": "start ms-photos:",
    "maps": "start bingmaps:",
    "store": "start ms-windows-store:",
    "microsoft store": "start ms-windows-store:",
}

@function_tool()
async def open_application(
    context: RunContext,  # type: ignore
    app_name: str
) -> str:
    """
    Open an application on the user's computer. Use this when user says "open Chrome", "launch VS Code",
    "start calculator", "open Spotify", etc.
    
    Args:
        app_name: Name of the application to open. Examples: "chrome", "vs code", "calculator", "notepad", 
                  "spotify", "file explorer", "task manager", "settings", "paint", "word", "excel", "discord"
    """
    try:
        app_key = app_name.lower().strip()
        
        if app_key in _APP_REGISTRY:
            cmd = _APP_REGISTRY[app_key]
            subprocess.Popen(cmd, shell=True)
            logging.info(f"Opened application: {app_name} (cmd: {cmd})")
            return f"Opened {app_name} successfully."
        
        # Try to open it directly as a command
        try:
            subprocess.Popen(f"start {app_key}", shell=True)
            logging.info(f"Attempted to open: {app_name}")
            return f"Attempted to open {app_name}."
        except Exception:
            pass
        
        # List available apps if not found
        available = ", ".join(sorted(set(_APP_REGISTRY.keys())))
        return f"Could not find '{app_name}'. Available apps: {available}"
    except Exception as e:
        logging.error(f"Error opening {app_name}: {e}")
        return f"Failed to open {app_name}: {str(e)}"

# ============================================================
# TOOL 10: WIKIPEDIA SUMMARY
# ============================================================

@function_tool()
async def wikipedia_summary(
    context: RunContext,  # type: ignore
    topic: str
) -> str:
    """
    Get a Wikipedia summary about any topic. Use this for detailed knowledge lookups,
    definitions, biographical info, historical events, scientific concepts, etc.
    
    Args:
        topic: The topic to look up on Wikipedia. Examples: "Albert Einstein", "quantum computing", "Python programming"
    """
    try:
        # Use Wikipedia REST API directly — no extra package needed
        url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{topic.replace(' ', '_')}"
        response = requests.get(url, timeout=10, headers={"User-Agent": "Neura/2.0"})
        
        if response.status_code == 200:
            data = response.json()
            title = data.get("title", topic)
            extract = data.get("extract", "")
            
            if extract:
                # Truncate to ~300 chars for voice-friendly output
                if len(extract) > 300:
                    extract = extract[:297] + "..."
                logging.info(f"Wikipedia: {title}")
                return f"{title}: {extract}"
            return f"No summary found for '{topic}' on Wikipedia."
        elif response.status_code == 404:
            return f"No Wikipedia article found for '{topic}'. Try a different search term."
        else:
            return f"Wikipedia lookup failed (status {response.status_code})."
    except Exception as e:
        logging.error(f"Wikipedia error for '{topic}': {e}")
        return f"Failed to look up '{topic}' on Wikipedia: {str(e)}"

# ============================================================
# TOOL 11: TRANSLATE TEXT
# ============================================================

@function_tool()
async def translate_text(
    context: RunContext,  # type: ignore
    text: str,
    target_language: str,
    source_language: str = "auto"
) -> str:
    """
    Translate text between languages. Use this when user asks to translate something.
    Supports all major languages including Tamil, Hindi, French, Spanish, etc.
    
    Args:
        text: The text to translate.
        target_language: The language to translate to (e.g., "Tamil", "Hindi", "French", "Spanish", "English").
        source_language: The source language. Default "auto" for auto-detection.
    """
    try:
        groq_key = os.environ.get("GROQ_API_KEY")
        if not groq_key:
            return "Translation failed: GROQ_API_KEY is not set in environment."
        
        from openai import OpenAI
        
        client = OpenAI(
            base_url="https://api.groq.com/openai/v1",
            api_key=groq_key,
        )
        
        src_info = f" from {source_language}" if source_language != "auto" else ""
        prompt = f"Translate the following text{src_info} to {target_language}. Return ONLY the translation, nothing else:\n\n{text}"
        
        response = client.chat.completions.create(
            model="llama-3.1-8b-instant",  # Fast model for quick translations
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=500,
        )
        
        translation = response.choices[0].message.content.strip()
        logging.info(f"Translated to {target_language}: {translation}")
        return f"Translation ({target_language}): {translation}"
    except Exception as e:
        logging.error(f"Translation error: {e}")
        return f"Translation failed: {str(e)}"

# ============================================================
# TOOL 12: YOUTUBE SEARCH & PLAY
# ============================================================

@function_tool()
async def search_youtube(
    context: RunContext,  # type: ignore
    query: str,
) -> str:
    """
    Search YouTube for videos and open the first result in the browser.
    Use this when user says "play a video", "search YouTube for", "find a video about",
    "play music", "play a song", etc.
    
    Args:
        query: What to search for on YouTube. Examples: "Python tutorial", "Tamil songs", "lo-fi music", "trending music video"
    """
    try:
        # Use DuckDuckGo to search YouTube
        with DDGS() as ddgs:
            search_query = f"site:youtube.com {query}"
            results = list(ddgs.text(search_query, max_results=5))
        
        if not results:
            # Fallback: search without site restriction
            with DDGS() as ddgs:
                results = list(ddgs.text(f"youtube {query}", max_results=5))
        
        if results:
            # Filter for YouTube URLs
            yt_results = []
            for r in results:
                url = r.get("href", "")
                title = r.get("title", "")
                if "youtube.com/watch" in url or "youtu.be/" in url:
                    yt_results.append({"title": title, "url": url})
                elif not yt_results:
                    yt_results.append({"title": title, "url": url})
            
            if yt_results:
                first = yt_results[0]
                # Open in default browser
                webbrowser.open(first["url"])
                logging.info(f"Opened YouTube video: {first['title']} - {first['url']}")
                
                if len(yt_results) > 1:
                    other_titles = ", ".join([r["title"][:40] for r in yt_results[1:3]])
                    return f"Playing: \"{first['title']}\". Other results: {other_titles}"
                return f"Playing: \"{first['title']}\""
        
        return f"No YouTube videos found for '{query}'."
    except Exception as e:
        logging.error(f"YouTube search error: {e}")
        return f"Failed to search YouTube: {str(e)}"