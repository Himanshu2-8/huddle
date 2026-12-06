export type Room = {
    name: string;
    adminId: string;
    members: Map<string, string>;
    pending: Map<string, string>;
    expiresAt: number;
    timer: NodeJS.Timeout;
};
export type SignalData = {
    type: 'offer';
    sdp: RTCSessionDescriptionInit;
} | {
    type: 'answer';
    sdp: RTCSessionDescriptionInit;
} | {
    type: 'candidate';
    candidate: RTCIceCandidateInit;
};
export declare const Rooms: Map<string, Room>;
export declare const ROOM_TTL_MS: number;
//# sourceMappingURL=room.d.ts.map