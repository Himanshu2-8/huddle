import type { Member } from "@/App";
import { useRef } from "react";

export function useWebRTC(roomName: string, members: Member[]) {

  const localStream = useRef<MediaStream | null>(null); // The local media stream (microphone input)
  const peers = useRef<Map<string, RTCPeerConnection>>(new Map()); // A map of peer connections, keyed by member ID
  const pendingCandidates = useRef<Map<string, RTCIceCandidateInit[]>>(new Map()); // A map of pending ICE candidates for each member, keyed by member ID
  const remoteStreams = useRef<Map<string, MediaStream>>(new Map()); // A map of remote media streams of other members, keyed by member ID

  async function startMic() {
    try {
      localStream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      console.log(err);
    }
  }

  return { remoteStreams, startMic };

}