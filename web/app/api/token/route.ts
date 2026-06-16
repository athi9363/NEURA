import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const room = request.nextUrl.searchParams.get('room');
  const username = request.nextUrl.searchParams.get('username') || 'Vikas';

  if (!room) {
    return NextResponse.json(
      { error: 'Missing "room" query parameter' },
      { status: 400 }
    );
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const wsUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !wsUrl) {
    return NextResponse.json(
      { error: 'Server misconfigured (missing LiveKit API Key/Secret/URL)' },
      { status: 500 }
    );
  }

  try {
    const at = new AccessToken(apiKey, apiSecret, {
      identity: username,
      ttl: '10m',
    });

    at.addGrant({
      roomJoin: true,
      room: room,
      canPublish: true,
      canSubscribe: true,
    });

    const token = await at.toJwt();

    // Automatically dispatch the agent to this room
    try {
      const dispatchClient = new AgentDispatchClient(wsUrl, apiKey, apiSecret);
      await dispatchClient.createDispatch(room, 'neura');
      console.log(`Successfully dispatched agent 'neura' to room ${room}`);
    } catch (dispatchErr: any) {
      console.log(`Agent dispatch note: ${dispatchErr?.message || 'Agent may already be in room or rule exists'}`);
    }

    return NextResponse.json({
      token,
      url: wsUrl,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to generate token' },
      { status: 500 }
    );
  }
}
