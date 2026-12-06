export type Room = {
  name: string;
  adminId: string;
  members: Map<string, string>;
  pending: Map<string, string>;
  expiresAt: number;
  timer: NodeJS.Timeout;
};

export type SignalData =
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'candidate'; candidate: RTCIceCandidateInit }

export const Rooms = new Map<string, Room>();
export const ROOM_TTL_MS = 10 * 60 * 1000;
