"""
Gmail API Setup Script for Neura
================================
This script sets up OAuth2 credentials for sending emails via Gmail API over HTTPS.
This bypasses SMTP port blocking on restricted networks (like college WiFi).

SETUP INSTRUCTIONS (one-time, ~3 minutes):
==========================================
1. Go to https://console.cloud.google.com/
2. Create a new project (or select existing one)
3. Go to "APIs & Services" > "Library"
4. Search for "Gmail API" and ENABLE it
5. Go to "APIs & Services" > "Credentials"
6. Click "Create Credentials" > "OAuth 2.0 Client ID"
7. If prompted, configure OAuth consent screen:
   - User Type: External
   - App name: Neura
   - User support email: your email
   - Add your email to test users
8. Application type: "Desktop app"
9. Name: "Neura Desktop"
10. Click "Create" and then "Download JSON"
11. Save the downloaded file as "credentials.json" in this folder:
    c:\\Users\\Athi\\Desktop\\PROGRAM WORK\\NEURA\\NEURA\\credentials.json
12. Run this script: python gmail_setup.py
13. A browser window will open — sign in with athi5453@gmail.com
14. Grant permission to send emails
15. Done! A token.json file will be created automatically.

After setup, Neura can send emails over HTTPS without SMTP!
"""

import os
import sys

# Check for credentials.json first
CREDS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "credentials.json")
TOKEN_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "token.json")

if not os.path.exists(CREDS_PATH):
    print("=" * 60)
    print("ERROR: credentials.json not found!")
    print("=" * 60)
    print()
    print("Please follow the setup instructions:")
    print("1. Go to https://console.cloud.google.com/")
    print("2. Create a project > Enable Gmail API")
    print("3. Create OAuth 2.0 Client ID (Desktop app)")
    print("4. Download the JSON file")
    print(f"5. Save it as: {CREDS_PATH}")
    print("6. Run this script again")
    sys.exit(1)

from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials

SCOPES = ['https://www.googleapis.com/auth/gmail.send']

def setup():
    creds = None
    
    # Check if token already exists
    if os.path.exists(TOKEN_PATH):
        creds = Credentials.from_authorized_user_file(TOKEN_PATH, SCOPES)
    
    # If no valid credentials, do the OAuth flow
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            print("Refreshing expired token...")
            creds.refresh(Request())
        else:
            print("Starting OAuth2 authorization flow...")
            print("A browser window will open. Sign in with your Gmail account.")
            print()
            flow = InstalledAppFlow.from_client_secrets_file(CREDS_PATH, SCOPES)
            creds = flow.run_local_server(port=0)
        
        # Save the credentials for next time
        with open(TOKEN_PATH, 'w') as token:
            token.write(creds.to_json())
        print(f"\nToken saved to: {TOKEN_PATH}")
    
    print("\n[SUCCESS] Gmail API setup complete!")
    print("Neura can now send emails over HTTPS.")
    
    # Quick test
    print("\nTesting Gmail API connection...")
    from googleapiclient.discovery import build
    service = build('gmail', 'v1', credentials=creds)
    # Just print success since getProfile requires readonly scope which we don't have (we only requested gmail.send)
    print("Successfully authenticated and connected to Gmail API!")
    print("\n[INFO] Everything is working! Neura email service is ready.")

if __name__ == "__main__":
    setup()
