import asyncio
from mem0 import AsyncMemoryClient
from dotenv import load_dotenv

load_dotenv()

async def test():
    m = AsyncMemoryClient()
    results = await m.get_all(filters={"user_id": "Vikas"})
    print("TYPE:", type(results))
    print("CONTENT:", results)

asyncio.run(test())
