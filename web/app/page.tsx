"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Room,
  RoomEvent,
  Track,
  Participant,
  RemoteParticipant,
  LocalParticipant,
  TranscriptionSegment,
} from "livekit-client";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  Phone,
  PhoneOff,
  Terminal,
  Volume2,
  VolumeX,
  Sparkles,
  Cloud,
  Mail,
  User,
  Cpu,
  RefreshCw,
  Copy,
  Check,
  Trash2,
  Send,
  Download,
  ArrowDown,
  Newspaper,
  Play,
  Monitor,
  Calculator,
  StickyNote,
  AppWindow,
  ScreenShare,
  ScreenShareOff,
} from "lucide-react";

interface TranscriptMessage {
  id: string;
  segmentId?: string;
  sender: "user" | "neura" | "system";
  text: string;
  timestamp: string;
  responseTime?: number;
  copiedAt?: number;
}

interface LogMessage {
  id: string;
  text: string;
  type: "info" | "success" | "warn" | "error";
  time: string;
}

export default function NeuraDashboard() {
  const [roomName, setRoomName] = useState("neura-room");
  const [participantName, setParticipantName] = useState("Athi");
  const [connectionStatus, setConnectionStatus] = useState<
    "disconnected" | "connecting" | "connected" | "disconnecting" | "error"
  >("disconnected");
  const [errorMessage, setErrorMessage] = useState("");
  const [isMicEnabled, setIsMicEnabled] = useState(true);
  const [isCameraEnabled, setIsCameraEnabled] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptMessage[]>([]);
  const [logs, setLogs] = useState<LogMessage[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [isAgentTyping, setIsAgentTyping] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const micMonitorRef = useRef<number | null>(null);
  const lastUserMsgTimeRef = useRef<number>(0);
  const agentTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userAtBottomRef = useRef(true);

  const roomRef = useRef<Room | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenShareVideoRef = useRef<HTMLVideoElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    addLog("Neura Interface Initialized.", "info");
    addLog("Auto-detection language system ready (Tamil/English).", "info");
    addLog("Ready to connect to LiveKit Cloud.", "success");
    return () => { disconnect(); };
  }, []);

  // No auto-scroll — user controls scroll manually.
  // Show scroll-to-bottom button with unread badge when new messages arrive.
  useEffect(() => {
    if (transcripts.length > 0) {
      const lastMsg = transcripts[transcripts.length - 1];
      // Check if user is already at the bottom
      const el = transcriptScrollRef.current;
      if (el) {
        const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        if (!isAtBottom && lastMsg.sender === "neura") {
          setUnreadCount((prev) => prev + 1);
          setShowScrollBtn(true);
        }
      }
    }
  }, [transcripts]);

  // Monitor scroll position in transcript panel
  const handleTranscriptScroll = useCallback(() => {
    const el = transcriptScrollRef.current;
    if (!el) return;
    const threshold = 60; // px from bottom
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
    userAtBottomRef.current = isAtBottom;
    if (isAtBottom) {
      setShowScrollBtn(false);
      setUnreadCount(0);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
    userAtBottomRef.current = true;
    setShowScrollBtn(false);
    setUnreadCount(0);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInputFocused = target.tagName === "INPUT" || target.tagName === "TEXTAREA";

      // Escape: blur input
      if (e.key === "Escape" && isInputFocused) {
        (target as HTMLInputElement).blur();
        return;
      }

      // M key: toggle mic (only when not typing)
      if (e.key === "m" && !isInputFocused && connectionStatus === "connected") {
        e.preventDefault();
        toggleMic();
        return;
      }

      // Ctrl+Shift+E: export transcript
      if (e.ctrlKey && e.shiftKey && e.key === "E") {
        e.preventDefault();
        exportTranscript();
        return;
      }

      // S key: toggle screen share (only when not typing)
      if (e.key === "s" && !isInputFocused && connectionStatus === "connected") {
        e.preventDefault();
        toggleScreenShare();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [connectionStatus, transcripts]);

  const addLog = (text: string, type: "info" | "success" | "warn" | "error" = "info") => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev.slice(-49), { id: Math.random().toString(), text, type, time }]);
  };

  const addTranscript = (sender: "user" | "neura" | "system", text: string, segmentId?: string) => {
    const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    
    // Track timing for response time calculation
    if (sender === "user") {
      lastUserMsgTimeRef.current = Date.now();
      setIsAgentTyping(true);
      // Auto-clear typing after 30s max
      if (agentTypingTimerRef.current) clearTimeout(agentTypingTimerRef.current);
      agentTypingTimerRef.current = setTimeout(() => setIsAgentTyping(false), 30000);
    }

    let responseTime: number | undefined;
    if (sender === "neura" && lastUserMsgTimeRef.current > 0) {
      responseTime = Math.round((Date.now() - lastUserMsgTimeRef.current) / 100) / 10;
      setIsAgentTyping(false);
      if (agentTypingTimerRef.current) clearTimeout(agentTypingTimerRef.current);
    }

    setTranscripts((prev) => {
      // If segmentId provided, update existing entry instead of duplicating
      if (segmentId) {
        const idx = prev.findIndex((m) => m.segmentId === segmentId);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], text, timestamp, responseTime: updated[idx].responseTime || responseTime };
          return updated;
        }
      }
      return [...prev, { id: Math.random().toString(), segmentId, sender, text, timestamp, responseTime }];
    });
  };

  const copyToClipboard = async (text: string, msgId: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback for older browsers
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const clearTranscripts = () => {
    setTranscripts([]);
    setUnreadCount(0);
    setShowScrollBtn(false);
    addLog("Transcript cleared.", "info");
  };

  const exportTranscript = () => {
    if (transcripts.length === 0) {
      addLog("No transcripts to export.", "warn");
      return;
    }
    const lines = transcripts.map((msg) => {
      const sender = msg.sender === "neura" ? "Neura" : msg.sender === "user" ? participantName : "System";
      const time = msg.timestamp;
      const rt = msg.responseTime ? ` (${msg.responseTime}s)` : "";
      return `[${time}] ${sender}${rt}: ${msg.text}`;
    });
    const content = `NEURA Conversation Transcript\nExported: ${new Date().toLocaleString()}\n${"=".repeat(50)}\n\n${lines.join("\n")}`;
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `neura-transcript-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    addLog("Transcript exported successfully.", "success");
  };

  const connect = async () => {
    if (connectionStatus !== "disconnected") return;
    setConnectionStatus("connecting");
    setErrorMessage("");
    addLog(`Initiating connection to room "${roomName}" as "${participantName}"...`, "info");

    try {
      const res = await fetch(`/api/token?room=${encodeURIComponent(roomName)}&username=${encodeURIComponent(participantName)}`);
      if (!res.ok) throw new Error((await res.text()) || "Failed to fetch token");
      const { token, url } = await res.json();
      addLog("Token generated successfully. Connecting to LiveKit room...", "success");

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: {
          autoGainControl: true,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      roomRef.current = room;

      room.on(RoomEvent.Connected, () => {
        setConnectionStatus("connected");
        addLog("Connected to LiveKit Cloud successfully.", "success");
        addTranscript("system", "Secure uplink established. Neura online.");
        if (isMicEnabled) {
          room.localParticipant.setMicrophoneEnabled(true).then(() => {
            addLog("Microphone streaming active.", "info");
            setupLocalAudioAnalysis();
            startMicMonitor();
          }).catch((err) => {
            addLog(`Microphone error: ${err.message}`, "error");
            console.error("Microphone enable error:", err);
          });
        }
        if (isCameraEnabled) {
          room.localParticipant.setCameraEnabled(true).then(() => {
            addLog("Camera streaming active.", "info");
            attachLocalVideo();
          });
        }
        // Focus chat input on connect
        setTimeout(() => chatInputRef.current?.focus(), 300);
      });

      room.on(RoomEvent.Disconnected, (reason) => {
        setConnectionStatus("disconnected");
        addLog(`Disconnected: ${reason || "User action"}`, "warn");
        addTranscript("system", "Uplink terminated.");
        cleanupRoom();
      });

      room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        addLog(`Subscribed to track: ${track.kind} from ${participant.identity}`, "info");
        if (track.kind === "audio") {
          const element = track.attach();
          if (isMuted) element.muted = true;
          setupAgentAudioAnalysis(track.mediaStreamTrack);
        }
      });

      room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
        addLog(`Unsubscribed from track: ${track.kind} from ${participant.identity}`, "info");
      });

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setAgentSpeaking(speakers.some((s) => s.identity.toLowerCase().includes("neura") || s.identity.toLowerCase().includes("agent")));
        setUserSpeaking(speakers.some((s) => s.identity === room.localParticipant?.identity));
      });

      room.on(RoomEvent.TranscriptionReceived, (segments: TranscriptionSegment[], participant?: Participant) => {
        for (const seg of segments) {
          const text = seg.text?.trim();
          if (!text) continue;
          const isAgent = participant?.identity !== room.localParticipant?.identity;
          const sender = isAgent ? "neura" : "user";
          // Use segment id to update in-place (avoids duplicate lines for streaming)
          addTranscript(sender, text, seg.id);
          // Only log the final version to reduce noise
          if (seg.final) {
            addLog(`[Transcript] ${isAgent ? "Neura" : "User"}: "${text}"`, "info");
          }
        }
      });

      // Register text stream handler for agent chat responses (lk.chat topic)
      try {
        room.registerTextStreamHandler("lk.chat", (reader, participantIdentity: any) => {
          const pIdentity = typeof participantIdentity === "string" ? participantIdentity : participantIdentity?.identity;
          if (pIdentity === room.localParticipant?.identity) return;
          reader.readAll().then((text) => {
            if (text.trim()) {
              addTranscript("neura", text.trim());
              addLog(`[Chat] Neura: "${text.trim()}"`, "info");
            }
          }).catch((err) => {
            console.error("Error reading chat text stream:", err);
          });
        });
        addLog("Chat text stream handler registered.", "info");
      } catch (e) {
        console.warn("Could not register text stream handler:", e);
      }

      room.on(RoomEvent.DataReceived, (payload, participant) => {
        try {
          const dataStr = new TextDecoder().decode(payload);
          const data = JSON.parse(dataStr);
          if (data.type === "transcript") addTranscript(data.sender, data.text);
          else if (data.type === "tool_call") addLog(`Neura executing tool: ${data.tool_name}(${JSON.stringify(data.args)})`, "warn");
          else if (data.type === "tool_result") addLog(`Tool result: ${data.result}`, "success");
          else addLog(`Data from ${participant?.identity}: ${dataStr}`, "info");
        } catch {
          addTranscript("neura", new TextDecoder().decode(payload));
        }
      });

      await room.connect(url, token);
      startVisualizerLoop();
    } catch (err: any) {
      setConnectionStatus("error");
      setErrorMessage(err.message || "Failed to connect");
      addLog(`Connection error: ${err.message}`, "error");
      cleanupRoom();
    }
  };

  const disconnect = async () => {
    if (roomRef.current) {
      setConnectionStatus("disconnecting");
      addLog("Closing room connection...", "info");
      await roomRef.current.disconnect();
    }
    cleanupRoom();
  };

  const cleanupRoom = () => {
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    if (micMonitorRef.current) cancelAnimationFrame(micMonitorRef.current);
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") audioCtxRef.current.close();
    audioCtxRef.current = null;
    analyserRef.current = null;
    localAnalyserRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (screenShareVideoRef.current) screenShareVideoRef.current.srcObject = null;
    setAgentSpeaking(false);
    setUserSpeaking(false);
    setMicLevel(0);
    setIsAgentTyping(false);
    setIsScreenSharing(false);
    setConnectionStatus("disconnected");
    roomRef.current = null;
  };

  const toggleMic = async () => {
    const next = !isMicEnabled;
    setIsMicEnabled(next);
    if (roomRef.current?.localParticipant) {
      await roomRef.current.localParticipant.setMicrophoneEnabled(next);
      addLog(next ? "Microphone enabled." : "Microphone muted.", "info");
      if (next) {
        setupLocalAudioAnalysis();
        startMicMonitor();
      } else {
        localAnalyserRef.current = null;
        if (micMonitorRef.current) cancelAnimationFrame(micMonitorRef.current);
        setMicLevel(0);
      }
    }
  };

  const toggleCamera = async () => {
    const next = !isCameraEnabled;
    setIsCameraEnabled(next);
    if (roomRef.current?.localParticipant) {
      await roomRef.current.localParticipant.setCameraEnabled(next);
      addLog(next ? "Camera active." : "Camera disabled.", "info");
      if (next) setTimeout(attachLocalVideo, 500);
      else if (localVideoRef.current) localVideoRef.current.srcObject = null;
    }
  };

  const attachLocalVideo = () => {
    const room = roomRef.current;
    if (!room) return;
    const pub = room.localParticipant.videoTrackPublications.values().next().value;
    if (pub?.track && localVideoRef.current) pub.track.attach(localVideoRef.current);
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (roomRef.current) {
      roomRef.current.remoteParticipants.forEach((p) => {
        p.audioTrackPublications.forEach((pub) => {
          if (pub.track) {
            const el = pub.track.attachedElements[0] as HTMLAudioElement;
            if (el) el.muted = next;
          }
        });
      });
    }
    addLog(next ? "Speakers muted." : "Speakers unmuted.", "info");
  };

  const toggleScreenShare = async () => {
    if (!roomRef.current?.localParticipant) {
      addLog("Must be connected to share screen.", "warn");
      return;
    }
    const next = !isScreenSharing;
    try {
      await roomRef.current.localParticipant.setScreenShareEnabled(next);
      setIsScreenSharing(next);
      if (next) {
        addLog("Screen sharing started.", "success");
        addTranscript("system", "📺 Screen sharing active. Neura can see your screen.");
        // Attach screen share track to preview
        setTimeout(() => {
          const room = roomRef.current;
          if (!room) return;
          for (const [, pub] of room.localParticipant.trackPublications) {
            if (pub.source === "screen_share" && pub.track && screenShareVideoRef.current) {
              pub.track.attach(screenShareVideoRef.current);
              break;
            }
          }
        }, 500);
      } else {
        addLog("Screen sharing stopped.", "info");
        addTranscript("system", "Screen sharing ended.");
        if (screenShareVideoRef.current) screenShareVideoRef.current.srcObject = null;
      }
    } catch (err: any) {
      // User cancelled the screen share picker
      if (err.name === "NotAllowedError" || err.message?.includes("cancel")) {
        addLog("Screen share cancelled by user.", "info");
      } else {
        addLog(`Screen share error: ${err.message}`, "error");
        console.error("Screen share error:", err);
      }
      setIsScreenSharing(false);
    }
  };

  const setupAgentAudioAnalysis = (mediaStreamTrack: MediaStreamTrack) => {
    try {
      const ctx = audioCtxRef.current || new (window.AudioContext || (window as any).webkitAudioContext)();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;
      const src = ctx.createMediaStreamSource(new MediaStream([mediaStreamTrack]));
      src.connect(analyser);
    } catch (e) { console.error("Audio analysis setup failed", e); }
  };

  const setupLocalAudioAnalysis = () => {
    const room = roomRef.current;
    if (!room) return;
    const pub = room.localParticipant.audioTrackPublications.values().next().value;
    if (!pub?.track?.mediaStreamTrack) return;
    try {
      const ctx = audioCtxRef.current || new (window.AudioContext || (window as any).webkitAudioContext)();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      localAnalyserRef.current = analyser;
      const src = ctx.createMediaStreamSource(new MediaStream([pub.track.mediaStreamTrack]));
      src.connect(analyser);
    } catch (e) { console.error("Local audio analysis failed", e); }
  };

  const startMicMonitor = () => {
    if (micMonitorRef.current) cancelAnimationFrame(micMonitorRef.current);
    const monitor = () => {
      if (localAnalyserRef.current) {
        const arr = new Uint8Array(localAnalyserRef.current.frequencyBinCount);
        localAnalyserRef.current.getByteFrequencyData(arr);
        let sum = 0;
        for (let i = 0; i < arr.length; i++) sum += arr[i];
        const avg = sum / arr.length;
        setMicLevel(avg);
      }
      micMonitorRef.current = requestAnimationFrame(monitor);
    };
    monitor();
  };

  const startVisualizerLoop = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const bufLen = 128;
    const dataArr = new Uint8Array(bufLen);
    const localArr = new Uint8Array(bufLen);

    const render = () => {
      animationFrameRef.current = requestAnimationFrame(render);
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (analyserRef.current) analyserRef.current.getByteFrequencyData(dataArr);
      else dataArr.fill(0);
      if (localAnalyserRef.current) localAnalyserRef.current.getByteFrequencyData(localArr);
      else localArr.fill(0);

      let agentAmp = 0, userAmp = 0;
      for (let i = 0; i < bufLen; i++) { agentAmp += dataArr[i]; userAmp += localArr[i]; }
      agentAmp /= bufLen;
      userAmp /= bufLen;

      const cx = w / 2, cy = h / 2, baseR = 80;
      let ringColor = "#00f2fe", amp = userAmp;

      if (agentSpeaking || agentAmp > 5) { ringColor = "#f6d365"; amp = agentAmp; }
      else if (userSpeaking || userAmp > 5) { ringColor = "#00f2fe"; amp = userAmp; }
      else if (connectionStatus === "connected") { ringColor = "#4facfe"; amp = 2 + Math.sin(Date.now() / 400) * 2; }

      ctx.shadowBlur = 15 + amp * 0.4;
      ctx.shadowColor = ringColor;
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let a = 0; a < 360; a += 2) {
        const rad = (a * Math.PI) / 180;
        const off = Math.sin(rad * 8 + Date.now() / 200) * (amp * 0.15);
        const r = baseR + off;
        const x = cx + Math.cos(rad) * r, y = cy + Math.sin(rad) * r;
        a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = ringColor + "55";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = cx - 60; x <= cx + 60; x += 2) {
        const rel = (x - cx) / 60;
        const bell = Math.exp(-Math.pow(rel * 2.5, 2));
        const y = cy + Math.sin(x * 0.08 + Date.now() / 150) * amp * 0.5 * bell;
        x === cx - 60 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    render();
  };

  const triggerQuickCommand = async (command: string) => {
    if (connectionStatus !== "connected") { addLog("Must be connected first.", "warn"); return; }
    addLog(`Sending: "${command}"`, "info");
    addTranscript("user", command);
    if (roomRef.current) {
      try {
        // Use sendText with lk.chat topic — this is what the LiveKit agent SDK expects
        await roomRef.current.localParticipant.sendText(command, { topic: "lk.chat" });
        addLog(`Text sent via lk.chat topic.`, "success");
      } catch (err: any) {
        addLog(`Failed to send text: ${err.message}`, "error");
        console.error("sendText error:", err);
        // Fallback: try sendChatMessage
        try {
          await roomRef.current.localParticipant.sendChatMessage(command);
          addLog(`Text sent via sendChatMessage fallback.`, "success");
        } catch (err2: any) {
          addLog(`Fallback also failed: ${err2.message}`, "error");
        }
      }
    }
  };

  const orbClass = agentSpeaking ? "core-orb core-orb--agent" : userSpeaking ? "core-orb core-orb--user" : connectionStatus === "connected" ? "core-orb core-orb--standby" : "core-orb core-orb--offline";
  const statusClass = agentSpeaking ? "core-status-badge core-status--talking" : userSpeaking ? "core-status-badge core-status--listening" : connectionStatus === "connected" ? "core-status-badge core-status--standby" : "core-status-badge core-status--offline";
  const statusText = agentSpeaking ? "NEURA TALKING" : userSpeaking ? "LISTENING..." : connectionStatus === "connected" ? "STANDBY" : "OFFLINE";

  // Count user + neura messages (exclude system)
  const messageCount = transcripts.filter((m) => m.sender !== "system").length;

  return (
    <main className="page-wrapper">
      <div className="bg-glow bg-glow--cyan" />
      <div className="bg-glow bg-glow--gold" />

      {/* HEADER */}
      <header className="site-header">
        <div className="header-brand">
          <div className="brand-icon-wrap">
            <div className="brand-icon-inner">
              <Sparkles />
            </div>
          </div>
          <div>
            <h1 className="brand-title">
              NEURA <span className="brand-badge">Uplink V2.0</span>
            </h1>
            <p className="brand-subtitle">Neural Enhanced Understanding &amp; Reasoning Assistant</p>
          </div>
        </div>
        <div className="header-status">
          <div className="header-status-text">
            <span className="header-status-label">Target Node</span>
            <span className="header-status-value">voiceassist-vro481l4</span>
          </div>
          <div className="status-dot" />
        </div>
      </header>

      {/* DASHBOARD */}
      <div className="dashboard">

        {/* LEFT COLUMN */}
        <div className="col-stack">

          {/* Link Configuration */}
          <div className="glass-panel">
            <h2 className="section-title"><Cpu /> Link Configuration</h2>

            {connectionStatus === "disconnected" ? (
              <>
                <div className="form-group">
                  <label className="form-label">LiveKit Room Name</label>
                  <input className="cyber-input" type="text" value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="Room Name" />
                </div>
                <div className="form-group">
                  <label className="form-label">Authorized Operator</label>
                  <input className="cyber-input" type="text" value={participantName} onChange={(e) => setParticipantName(e.target.value)} placeholder="Name" />
                </div>
                <button className="btn btn-primary" onClick={connect}>
                  <Phone /> Initialize Link
                </button>
              </>
            ) : (
              <>
                <div className="conn-info">
                  <div className="conn-info-row">
                    <span className="conn-info-label">Linked Room</span>
                    <span className="conn-info-value">{roomName}</span>
                  </div>
                  <div className="conn-info-row">
                    <span className="conn-info-label">Operator</span>
                    <span className="conn-info-value conn-info-value--cyan">{participantName}</span>
                  </div>
                  <div className="conn-info-row">
                    <span className="conn-info-label">Uplink Status</span>
                    <span className={`conn-info-value ${connectionStatus === "connected" ? "conn-info-value--green" : "conn-info-value--yellow"}`}>
                      {connectionStatus}
                    </span>
                  </div>
                  <div className="conn-info-row">
                    <span className="conn-info-label">LLM Engine</span>
                    <span className="conn-info-value conn-info-value--cyan">Llama 4 Scout 17B</span>
                  </div>
                </div>

                <div className="media-controls">
                  <button onClick={toggleMic} title={isMicEnabled ? "Mute Mic (M)" : "Unmute Mic (M)"} className={`btn-toggle ${isMicEnabled ? "btn-toggle--active" : "btn-toggle--danger"}`} style={{ position: "relative" }}>
                    {isMicEnabled ? <Mic /> : <MicOff />}
                    {isMicEnabled && connectionStatus === "connected" && (
                      <span className="mic-level-indicator" style={{
                        position: "absolute",
                        bottom: "-6px",
                        left: "50%",
                        transform: "translateX(-50%)",
                        width: `${Math.min(100, Math.max(20, micLevel * 2))}%`,
                        height: "3px",
                        borderRadius: "2px",
                        backgroundColor: micLevel > 15 ? "#00f2fe" : micLevel > 5 ? "#4facfe" : "#2a3a4a",
                        transition: "width 0.1s ease, background-color 0.1s ease",
                        boxShadow: micLevel > 15 ? "0 0 6px #00f2fe" : "none",
                      }} />
                    )}
                  </button>
                  <button onClick={toggleCamera} title={isCameraEnabled ? "Disable Video" : "Enable Video"} className={`btn-toggle ${isCameraEnabled ? "btn-toggle--active" : "btn-toggle--inactive"}`}>
                    {isCameraEnabled ? <Video /> : <VideoOff />}
                  </button>
                  <button onClick={toggleMute} title={isMuted ? "Unmute Sound" : "Mute Sound"} className={`btn-toggle ${isMuted ? "btn-toggle--danger" : "btn-toggle--inactive"}`}>
                    {isMuted ? <VolumeX /> : <Volume2 />}
                  </button>
                </div>

                <button className="btn btn-danger" onClick={disconnect}>
                  <PhoneOff /> Sever Uplink
                </button>
              </>
            )}

            {connectionStatus === "error" && (
              <div className="error-box">
                <strong>Connection Error:</strong> {errorMessage}
              </div>
            )}
          </div>

          {/* Telemetry Stream (Camera / Screen Share) */}
          <div className="glass-panel video-panel">
            <h2 className="section-title">
              <Video /> {isScreenSharing ? "Screen Share" : "Telemetry Stream"}
              {isScreenSharing && <span className="screen-share-live-tag">LIVE</span>}
            </h2>
            <div className="video-container">
              {isScreenSharing && connectionStatus === "connected" ? (
                <video ref={screenShareVideoRef} autoPlay playsInline muted className="video-el" style={{ transform: "none" }} />
              ) : isCameraEnabled && connectionStatus === "connected" ? (
                <video ref={localVideoRef} autoPlay playsInline muted className="video-el" />
              ) : (
                <div className="video-placeholder">
                  <div className="video-placeholder-icon"><VideoOff /></div>
                  <p className="video-placeholder-text">Visual telemetry offline.</p>
                  {connectionStatus === "connected" && (
                    <div className="video-placeholder-actions">
                      <button className="video-placeholder-link" onClick={toggleCamera}>
                        Enable Camera
                      </button>
                      <span className="video-placeholder-divider">or</span>
                      <button className="video-placeholder-link" onClick={toggleScreenShare}>
                        Share Screen
                      </button>
                    </div>
                  )}
                </div>
              )}
              {isScreenSharing && connectionStatus === "connected" && (
                <span className="video-live-badge video-live-badge--screen">SCREEN SHARE</span>
              )}
              {isCameraEnabled && !isScreenSharing && connectionStatus === "connected" && (
                <span className="video-live-badge">LIVE VIDEO FEED</span>
              )}
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: AI Core */}
        <div className="glass-panel core-panel">
          <div className="core-header">
            <h2 className="section-title" style={{ marginBottom: 0 }}>Neura Core</h2>
            <span className={statusClass}>{statusText}</span>
          </div>

          <div className="core-viz">
            {connectionStatus === "connected" && (
              <>
                <div className="holo-ring holo-ring--1" />
                <div className="holo-ring holo-ring--2" />
                <div className="holo-ring holo-ring--3" />
              </>
            )}
            <canvas ref={canvasRef} width={260} height={260} className="core-canvas" />
            <div className={orbClass} style={{
              boxShadow: agentSpeaking ? "0 0 40px rgba(246,211,101,0.7)" : userSpeaking ? "0 0 40px rgba(0,242,254,0.7)" : connectionStatus === "connected" ? "0 0 20px rgba(0,242,254,0.3)" : "none"
            }}>
              <div className="core-orb-inner">
                <Sparkles className={agentSpeaking ? "orb-icon--gold" : "orb-icon--cyan"} />
                <span className="core-orb-label">NEURA</span>
              </div>
            </div>
          </div>

          <div className="quick-prompts">
            <span className="quick-prompts-label">Quick Prompts</span>
            <div className="quick-prompts-grid">
              <button className="quick-btn" onClick={() => triggerQuickCommand("What is the weather in Pudukkottai?")}>
                <Cloud /> Weather
              </button>
              <button className="quick-btn" onClick={() => triggerQuickCommand("Send a test email to myself saying hello from Neura")}>
                <Mail /> Email
              </button>
              <button className="quick-btn" onClick={() => triggerQuickCommand("What is the latest news?")}>
                <Newspaper /> News
              </button>
              <button className="quick-btn" onClick={() => triggerQuickCommand("Play a trending music video")}>
                <Play /> YouTube
              </button>
              <button className="quick-btn" onClick={() => triggerQuickCommand("What is my system status?")}>
                <Monitor /> System
              </button>
              <button className="quick-btn" onClick={() => triggerQuickCommand("What is 256 * 789?")}>
                <Calculator /> Calculate
              </button>
              <button className="quick-btn" onClick={() => triggerQuickCommand("Show my notes")}>
                <StickyNote /> Notes
              </button>
              <button className="quick-btn" onClick={() => triggerQuickCommand("Open Chrome")}>
                <AppWindow /> Open App
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className="col-stack">

          {/* Live Transcript */}
          <div className="glass-panel transcript-panel">
            <div className="transcript-header">
              <div className="transcript-header-left">
                <h2 className="section-title" style={{ marginBottom: 0 }}><User /> Live Transcript</h2>
                {messageCount > 0 && (
                  <span className="transcript-count-badge">{messageCount}</span>
                )}
              </div>
              <div className="transcript-header-actions">
                {transcripts.length > 0 && (
                  <>
                    <button
                      className="transcript-action-btn"
                      onClick={exportTranscript}
                      title="Export transcript (Ctrl+Shift+E)"
                    >
                      <Download />
                    </button>
                    <button
                      className="transcript-action-btn transcript-action-btn--danger"
                      onClick={clearTranscripts}
                      title="Clear transcript"
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </div>
            </div>
            <div
              className="transcript-scroll"
              ref={transcriptScrollRef}
              onScroll={handleTranscriptScroll}
            >
              {transcripts.length === 0 ? (
                <div className="transcript-empty">
                  <p>{connectionStatus === "connected" ? "Standby. Speak to Neura or type below..." : "Voice transcripts will appear here once uplink is established."}</p>
                </div>
              ) : (
                transcripts.map((msg) => (
                  <div key={msg.id} className={`chat-bubble ${msg.sender === "neura" ? "chat-bubble--neura" : msg.sender === "user" ? "chat-bubble--user" : "chat-bubble--system"}`}>
                    {msg.sender !== "system" && (
                      <div className="chat-bubble-header">
                        <span className={`chat-sender ${msg.sender === "neura" ? "chat-sender--neura" : "chat-sender--user"}`}>
                          {msg.sender === "neura" ? "Neura" : participantName}
                        </span>
                        {msg.sender === "neura" && msg.responseTime && (
                          <span className="chat-response-time">{msg.responseTime}s</span>
                        )}
                      </div>
                    )}
                    <p className="chat-text">{msg.text}</p>
                    {msg.sender !== "system" && (
                      <div className="chat-bubble-footer">
                        <span className="chat-time">{msg.timestamp}</span>
                        <button
                          className={`chat-copy-btn ${copiedId === msg.id ? "chat-copy-btn--copied" : ""}`}
                          onClick={() => copyToClipboard(msg.text, msg.id)}
                          title="Copy message"
                        >
                          {copiedId === msg.id ? (
                            <><Check /> <span>Copied</span></>
                          ) : (
                            <><Copy /> <span>Copy</span></>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
              {/* Typing indicator */}
              {isAgentTyping && connectionStatus === "connected" && (
                <div className="chat-bubble chat-bubble--neura chat-bubble--typing">
                  <span className="chat-sender chat-sender--neura">Neura</span>
                  <div className="typing-indicator">
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                  </div>
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>

            {/* Scroll to bottom button */}
            {showScrollBtn && (
              <button className="scroll-to-bottom-btn" onClick={scrollToBottom}>
                <ArrowDown />
                {unreadCount > 0 && (
                  <span className="scroll-unread-badge">{unreadCount}</span>
                )}
              </button>
            )}

            {connectionStatus === "connected" && (
              <form className="chat-input-form" onSubmit={(e) => {
                e.preventDefault();
                const input = chatInputRef.current;
                if (input && input.value.trim()) { triggerQuickCommand(input.value.trim()); input.value = ""; }
              }}>
                <input
                  ref={chatInputRef}
                  name="text"
                  type="text"
                  placeholder="Type a message to Neura..."
                  className="chat-input"
                  autoComplete="off"
                />
                <button
                  type="button"
                  className={`chat-screen-btn ${isScreenSharing ? "chat-screen-btn--active" : ""}`}
                  onClick={toggleScreenShare}
                  title={isScreenSharing ? "Stop Screen Share (S)" : "Share Screen (S)"}
                >
                  {isScreenSharing ? <ScreenShareOff /> : <ScreenShare />}
                </button>
                <button type="submit" className="chat-send-btn" title="Send message">
                  <Send />
                </button>
              </form>
            )}
          </div>

          {/* Telemetry Logs */}
          <div className="glass-panel logs-panel">
            <h2 className="section-title"><Terminal /> Telemetry Logs</h2>
            <div className="logs-scroll">
              {logs.map((log) => (
                <div key={log.id} className="log-line">
                  <span className="log-time">[{log.time}]</span>
                  <span className={`log-icon--${log.type}`}>
                    {log.type === "error" ? "✖" : log.type === "success" ? "✔" : log.type === "warn" ? "⚠" : "ℹ"}
                  </span>
                  <span className="log-text">{log.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* FOOTER */}
      <footer className="site-footer">
        <p className="footer-text">© 2026 NEURA. Inspired by JARVIS. Core Agent powered by Groq + Llama 4 Scout.</p>
        <div className="footer-badges">
          <span className="footer-badge footer-badge--cyan"><Cpu /> AGENT: GROQ</span>
          <span className="footer-badge footer-badge--gold"><RefreshCw /> MEMORY: MEM0</span>
        </div>
      </footer>
    </main>
  );
}
