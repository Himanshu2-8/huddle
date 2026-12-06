import type { Member } from '@/App'
import { socket } from '@/socket'
import { useCallback, useEffect, useRef, useState } from 'react'

type SignalData =
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'candidate'; candidate: RTCIceCandidateInit }

export function useWebRTC(roomName: string, members: Member[]) {
  const localStreamRef = useRef<MediaStream | null>(null)
  const peers = useRef<Map<string, RTCPeerConnection>>(new Map())
  const pendingCandidates = useRef<Map<string, RTCIceCandidateInit[]>>(new Map())
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({})
  const [micReady, setMicReady] = useState(false)
  const [isMuted, setIsMuted] = useState(false)

  const flushCandidates = useCallback(async (id: string) => {
    const pc = peers.current.get(id)
    const candidates = pendingCandidates.current.get(id)
    if (!pc || !candidates) return

    for (const candidate of candidates) {
      await pc.addIceCandidate(candidate)
    }
    pendingCandidates.current.delete(id)
  }, [])

  const startMic = useCallback(async () => {
    if (localStreamRef.current) return

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    })
    localStreamRef.current = stream
    setMicReady(true)
    setIsMuted(false)

    for (const [id, pc] of peers.current) {
      stream.getTracks().forEach((track) => pc.addTrack(track, stream))
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      socket.emit('signal', {
        to: id,
        data: { type: 'offer', sdp: pc.localDescription },
      })
    }
  }, [])

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current
    if (!stream) return

    const nextMuted = !isMuted
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted
    })
    setIsMuted(nextMuted)
  }, [isMuted])

  const stopMic = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    setMicReady(false)
    setIsMuted(false)
  }, [])

  const createPeerConnection = useCallback((id: string) => {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    })

    const localStream = localStreamRef.current
    localStream?.getTracks().forEach((track) => pc.addTrack(track, localStream))

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('signal', {
          to: id,
          data: { type: 'candidate', candidate: event.candidate.toJSON() },
        })
      }
    }

    pc.ontrack = (event) => {
      const [stream] = event.streams
      if (stream) {
        setRemoteStreams((current) => ({ ...current, [id]: stream }))
      }
    }

    pc.onconnectionstatechange = () => {
      console.log('Connection:', id, pc.connectionState)
    }

    peers.current.set(id, pc)
    return pc
  }, [])

  const callPeer = useCallback(async (id: string) => {
    if (peers.current.has(id)) return

    const pc = createPeerConnection(id)
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)

    socket.emit('signal', {
      to: id,
      data: { type: 'offer', sdp: pc.localDescription },
    })
  }, [createPeerConnection])

  const handleSignal = useCallback(async (from: string, data: SignalData) => {
    if (data.type === 'offer') {
      const pc = peers.current.get(from) ?? createPeerConnection(from)
      await pc.setRemoteDescription(data.sdp)
      await flushCandidates(from)

      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      socket.emit('signal', {
        to: from,
        data: { type: 'answer', sdp: pc.localDescription },
      })
      return
    }

    if (data.type === 'answer') {
      const pc = peers.current.get(from)
      if (!pc) return

      await pc.setRemoteDescription(data.sdp)
      await flushCandidates(from)
      return
    }

    const pc = peers.current.get(from)
    if (pc?.remoteDescription) {
      await pc.addIceCandidate(data.candidate)
    } else {
      const candidates = pendingCandidates.current.get(from) ?? []
      candidates.push(data.candidate)
      pendingCandidates.current.set(from, candidates)
    }
  }, [createPeerConnection, flushCandidates])

  const closePeer = useCallback((id: string) => {
    const pc = peers.current.get(id)
    if (pc) {
      pc.onicecandidate = null
      pc.ontrack = null
      pc.onconnectionstatechange = null
      pc.close()
      peers.current.delete(id)
    }

    pendingCandidates.current.delete(id)
    setRemoteStreams((current) => {
      const remaining = { ...current }
      delete remaining[id]
      return remaining
    })
  }, [])

  const closeAllPeers = useCallback(() => {
    peers.current.forEach((pc) => {
      pc.onicecandidate = null
      pc.ontrack = null
      pc.onconnectionstatechange = null
      pc.close()
    })
    peers.current.clear()
    pendingCandidates.current.clear()
    setRemoteStreams({})
  }, [])

  useEffect(() => {
    if (!roomName) return

    const onSignal = ({ from, data }: { from: string; data: SignalData }) => {
      void handleSignal(from, data).catch((error: unknown) => {
        console.error('Failed to process WebRTC signal:', error)
      })
    }
    const onPeerLeft = ({ id }: { id: string }) => closePeer(id)

    socket.on('signal', onSignal)
    socket.on('user:left', onPeerLeft)
    socket.on('user:kicked', onPeerLeft)

    return () => {
      socket.off('signal', onSignal)
      socket.off('user:left', onPeerLeft)
      socket.off('user:kicked', onPeerLeft)
      closeAllPeers()
      stopMic()
    }
  }, [roomName, closeAllPeers, closePeer, handleSignal, stopMic])

  useEffect(() => {
    const selfId = socket.id
    if (!roomName || !micReady || !selfId) return

    members.forEach(({ id }) => {
      if (id !== selfId && selfId < id) {
        void callPeer(id).catch((error: unknown) => {
          console.error('Failed to start WebRTC call:', error)
        })
      }
    })
  }, [roomName, members, micReady, callPeer])

  return { remoteStreams, micReady, isMuted, startMic, toggleMute }
}
