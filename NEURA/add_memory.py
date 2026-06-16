import os
from dotenv import load_dotenv

# Load env from the NEURA directory
load_dotenv(r"c:\Users\Athi\Desktop\PROGRAM WORK\NEURA\NEURA\.env", override=True)

from mem0 import MemoryClient

client = MemoryClient(api_key=os.environ.get("MEM0_API_KEY"))

def add_new_memory(text):
    print(f"Adding memory: '{text}'...")
    response = client.add(text, user_id="Athi")
    print("Memory added successfully!")
    print(response)

if __name__ == "__main__":
    print("=== Neura Memory Adder ===")
    while True:
        memory_text = input("\nEnter a memory (or type 'exit' to quit): ")
        if memory_text.lower() in ['exit', 'quit']:
            break
        
        if memory_text.strip():
            add_new_memory(memory_text.strip())
