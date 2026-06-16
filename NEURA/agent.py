import os
import json
import logging
from datetime import datetime
from dotenv import load_dotenv

from livekit.agents import AutoSubscribe, JobContext, WorkerOptions, cli, llm
from livekit.agents.voice import Agent, AgentSession
from livekit.plugins import openai, silero, elevenlabs

from prompts import AGENT_INSTRUCTION, SESSION_INSTRUCTION
from tools import (
    get_weather, search_web, send_email,
    get_news, calculate, take_note, list_notes,
    set_reminder, get_system_info, open_application,
    wikipedia_summary, translate_text, search_youtube
)
from mem0 import AsyncMemoryClient

load_dotenv(override=True)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s', handlers=[logging.FileHandler("agent.log"), logging.StreamHandler()])


async def entrypoint(ctx: JobContext):
    mem0 = AsyncMemoryClient()
    user_name = 'Athi'

    # Load memories from Mem0
    try:
        results = await mem0.get_all(filters={"user_id": user_name})
    except Exception as e:
        logging.error(f"Failed to load memories from Mem0: {e}")
        results = []

    initial_ctx = llm.ChatContext()

    # Inject current date/time — compact format to save tokens
    now = datetime.now()
    date_str = now.strftime("%A, %B %d, %Y, %I:%M %p IST")
    initial_ctx.add_message(
        role="system",
        content=f"Current date/time: {date_str}. Use this for date questions.",
    )
    
    memory_str = ''
    if results:
        memory_list = results.get("results", []) if isinstance(results, dict) else results
        # Only keep the memory text, skip timestamps to save tokens
        memories = [r["memory"] for r in memory_list]
        memory_str = "; ".join(memories)
        logging.info(f"Memories: {memory_str}")
        initial_ctx.add_message(
            role="system",
            content=f"User: {user_name}. Context: {memory_str}",
        )
        
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    logging.info("Connected to LiveKit room successfully.")

    agent = Agent(
        instructions=AGENT_INSTRUCTION,
        chat_ctx=initial_ctx,
        tools=[
            get_weather, search_web, send_email,
            get_news, calculate, take_note, list_notes,
            set_reminder, get_system_info, open_application,
            wikipedia_summary, translate_text, search_youtube,
        ],
    )

    # ===== MODEL SELECTION =====
    # llama-4-scout-17b: 30,000 TPM (5x more than 8b), smart MoE model with 16 experts,
    # excellent tool calling, great multilingual support.
    # Fallback: llama-3.1-8b-instant if scout is unavailable.
    
    session = AgentSession(
        vad=silero.VAD.load(
            min_speech_duration=0.3,    # Require at least 300ms of speech to trigger
            min_silence_duration=0.5,   # Wait 500ms of silence before cutting off
            activation_threshold=0.4,   # Slightly lower threshold for better sensitivity
        ),
        stt=openai.STT(
            base_url="https://api.groq.com/openai/v1",
            api_key=os.environ.get("GROQ_API_KEY"),
            model="whisper-large-v3-turbo",
            # Don't hardcode language — let Whisper auto-detect for Tamil/English
            language="en",
            prompt="Neura AI assistant conversation with Athi. Topics: weather, email, web search, technology.",
        ),
        llm=openai.LLM(
            base_url="https://api.groq.com/openai/v1",
            api_key=os.environ.get("GROQ_API_KEY"),
            model="meta-llama/llama-4-scout-17b-16e-instruct",
            temperature=0.5,
        ),
        tts=elevenlabs.TTS(
            api_key=os.environ.get("ELEVENLABS_API_KEY"),
        ),
    )

    # Start the session
    await session.start(agent, room=ctx.room)
    logging.info("Voice Agent session started with llama-4-scout-17b.")

    # Generate initial greeting
    try:
        session.generate_reply(instructions=SESSION_INSTRUCTION)
        logging.info("Initial greeting generation triggered.")
    except Exception as e:
        logging.error(f"Failed to generate initial reply: {e}")

    # Shutdown hook: save conversation to Mem0 memory
    async def shutdown_hook():
        logging.info("Shutting down, saving chat context to memory...")
        messages_formatted = []

        try:
            chat_items = session.history.messages()
        except Exception:
            try:
                chat_items = session.history
            except Exception:
                logging.error("Could not access session history for memory save.")
                return

        logging.info(f"Chat context messages count: {len(chat_items) if chat_items else 0}")
        for item in (chat_items or []):
            try:
                content_str = item.content
                if isinstance(content_str, list):
                    text_parts = []
                    for c in content_str:
                        if isinstance(c, str):
                            text_parts.append(c)
                        elif hasattr(c, 'text'):
                            text_parts.append(c.text)
                    content_str = ''.join(text_parts)
                else:
                    content_str = str(content_str)
                    
                if memory_str and memory_str in content_str:
                    continue
                if item.role in ['user', 'assistant']:
                    messages_formatted.append({
                        "role": item.role,
                        "content": content_str.strip()
                    })
            except Exception as e:
                logging.error(f"Error processing chat message for memory: {e}")
                continue

        logging.info(f"Formatted messages to add to memory: {messages_formatted}")
        if messages_formatted:
            try:
                await mem0.add(messages_formatted, user_id="Athi")
                logging.info("Chat context saved to memory.")
            except Exception as e:
                logging.error(f"Failed to save to Mem0: {e}")

    ctx.add_shutdown_callback(shutdown_hook)


if __name__ == "__main__":
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint, agent_name="neura"))
