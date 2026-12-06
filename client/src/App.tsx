import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, AudioLines, Circle, Mic, MicOff } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { socket } from './socket'
import { useWebRTC } from './custom-hooks/useWebRTC'

export type Member = {
  id: string
  name: string
}

type RoomSession = {
  name: string
  expiresAt: number
  isAdmin: boolean
  members: Member[]
}

type ServerResponse = {
  ok?: boolean
  res?: string
  error?: string
  msg?: string
  roomName?: string
  expiresAt?: number
}

type JoinRequest = Member

function App() {
  const [mode, setMode] = useState<'create' | 'join'>('create')
  const [username, setUsername] = useState('')
  const [roomName, setRoomName] = useState('')
  const [isConnected, setIsConnected] = useState(socket.connected)
  const [isWaiting, setIsWaiting] = useState(false)
  const [room, setRoom] = useState<RoomSession | null>(null)
  const [requests, setRequests] = useState<JoinRequest[]>([])
  const [message, setMessage] = useState('')
  const { remoteStreams, micReady, isMuted, startMic, toggleMute } = useWebRTC(
    room?.name ?? '',
    room?.members ?? [],
  )

  useEffect(() => {
    const handleConnect = () => {
      setIsConnected(true)
      setMessage('')
    }
    const handleDisconnect = () => setIsConnected(false)
    const handleConnectError = () => {
      setIsConnected(false)
      setMessage('Unable to reach the room server. Try again in a moment.')
    }
    const handleApproved = ({
      roomName: approvedRoomName,
      expiresAt,
      members,
    }: {
      roomName: string
      expiresAt: number
      members: Member[]
    }) => {
      setRoom({
        name: approvedRoomName,
        expiresAt,
        isAdmin: false,
        members,
      })
      setIsWaiting(false)
      setMessage('')
    }
    const handleJoinRequest = (request: JoinRequest) => {
      setRequests((current) => [...current, request])
    }
    const handleUserJoined = (member: Member) => {
      setRoom((current) =>
        current && !current.members.some(({ id }) => id === member.id)
          ? { ...current, members: [...current.members, member] }
          : current,
      )
      setRequests((current) => current.filter(({ id }) => id !== member.id))
    }
    const handleUserLeft = ({ id }: { id: string }) => {
      setRoom((current) =>
        current
          ? { ...current, members: current.members.filter((member) => member.id !== id) }
          : current,
      )
    }
    const handleRoomDestroyed = () => {
      setRoom(null)
      setIsWaiting(false)
      setRequests([])
      setMessage('This room has closed.')
    }
    const handleKicked = () => {
      setRoom(null)
      setIsWaiting(false)
      setMessage('You were removed from the room.')
    }

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleConnectError)
    socket.on('room:approved', handleApproved)
    socket.on('room:join-request', handleJoinRequest)
    socket.on('user:joined', handleUserJoined)
    socket.on('user:left', handleUserLeft)
    socket.on('user:kicked', handleUserLeft)
    socket.on('room:destroyed', handleRoomDestroyed)
    socket.on('room:kicked', handleKicked)
    socket.connect()

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('connect_error', handleConnectError)
      socket.off('room:approved', handleApproved)
      socket.off('room:join-request', handleJoinRequest)
      socket.off('user:joined', handleUserJoined)
      socket.off('user:left', handleUserLeft)
      socket.off('user:kicked', handleUserLeft)
      socket.off('room:destroyed', handleRoomDestroyed)
      socket.off('room:kicked', handleKicked)
      socket.disconnect()
    }
  }, [])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')

    if (!socket.connected) {
      setMessage('Unable to reach the room server. Try again in a moment.')
      return
    }

    const cleanRoomName = roomName.trim()
    const cleanUsername = username.trim()
    if (!cleanRoomName || !cleanUsername) {
      setMessage('Add your name and a room name to continue.')
      return
    }

    if (mode === 'create') {
      socket.emit(
        'room:create',
        { roomName: cleanRoomName, username: cleanUsername },
        (response: ServerResponse) => {
          if (response.res !== 'ok' || !response.expiresAt) {
            setMessage(response.msg ?? 'Could not create that room.')
            return
          }

          setRoom({
            name: cleanRoomName,
            expiresAt: response.expiresAt,
            isAdmin: true,
            members: [{ id: socket.id ?? '', name: cleanUsername }],
          })
          setRequests([])
        },
      )
      return
    }

    socket.emit(
      'room:join-request',
      { roomName: cleanRoomName, username: cleanUsername },
      (response: ServerResponse) => {
        if (response.error || response.ok === false) {
          setMessage(response.error ?? response.msg ?? 'Could not join that room.')
          return
        }

        setIsWaiting(true)
      },
    )
  }

  const approveRequest = (request: JoinRequest) => {
    if (!room) return
    socket.emit('room:approve', { roomName: room.name, entrantId: request.id })
    setRequests((current) => current.filter(({ id }) => id !== request.id))
  }

  const returnToEntry = () => {
    socket.disconnect()
    setRoom(null)
    setRequests([])
    setIsWaiting(false)
    socket.connect()
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-[1120px] select-none flex-col px-6 max-sm:px-4">
      <header className="flex h-[82px] items-center justify-between border-b border-border max-sm:h-[68px]">
        <a
          className="inline-flex items-center gap-2.5 text-[15px] font-bold tracking-[-0.07em] text-foreground no-underline hover:cursor-pointer"
          href="/"
          aria-label="Huddle home"
        >
          <span className="grid size-[25px] place-items-center rounded-md border border-foreground">
            <AudioLines aria-hidden="true" className="size-4 stroke-[1.7]" />
          </span>
          huddle
        </a>
        <a
          aria-label="View Huddle on GitHub"
          className="grid size-9 place-items-center rounded-md text-foreground transition-colors hover:bg-muted hover:cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href="https://github.com/Himanshu2-8/huddle"
          rel="noreferrer"
          target="_blank"
        >
          <svg aria-hidden="true" className="size-5 fill-current" viewBox="0 0 24 24">
            <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
          </svg>
        </a>
      </header>

      {room ? (
        <section className="mx-auto my-auto w-full max-w-[640px] py-14 max-sm:py-10">
          <Button
            className="h-auto gap-2 px-0 text-[10px] text-muted-foreground"
            variant="link"
            onClick={returnToEntry}
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            Leave room
          </Button>

          <div className="mb-7 mt-12 max-sm:mt-9">
            <div className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground">
              YOUR ROOM
            </div>
            <h1 className="mb-2 mt-3 break-words text-5xl font-medium tracking-[-0.09em] text-foreground select-text max-sm:text-4xl">
              {room.name}
            </h1>
            <p className="text-[11px] leading-7 text-muted-foreground">
              {room.isAdmin ? 'You started this room.' : 'You made it in.'} Room closes at{' '}
              {new Date(room.expiresAt).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })}
              .
            </p>
          </div>

          <Card className="gap-0 rounded-xl border-border py-0 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border py-5">
              <div>
                <div className="text-[9px] font-semibold tracking-[0.1em] text-muted-foreground">
                  IN THIS ROOM
                </div>
                <CardTitle className="mt-1 text-sm font-medium">People</CardTitle>
              </div>
              <Badge
                className="size-7 justify-center rounded-md border-border bg-background p-0 text-[10px] text-muted-foreground"
                variant="outline"
              >
                {room.members.length}
              </Badge>
            </CardHeader>
            <CardContent className="px-5">
              <ul className="m-0 list-none p-0">
                {room.members.map((member, index) => (
                  <li
                    className="flex min-h-[52px] items-center gap-2.5 border-b border-border last:border-b-0"
                    key={member.id}
                  >
                    <span className="grid size-7 place-items-center rounded-md border border-border bg-muted text-[10px] text-foreground">
                      {member.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="text-[11px] text-foreground">{member.name}</span>
                    {member.id === socket.id && (
                      <span className="ml-auto text-[8px] tracking-[0.08em] text-muted-foreground">
                        YOU
                      </span>
                    )}
                    {index === 0 && (
                      <Badge
                        className="rounded-sm border-border px-1.5 py-0.5 text-[8px] tracking-[0.08em] text-muted-foreground"
                        variant="outline"
                      >
                        HOST
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>

              {room.isAdmin && requests.length > 0 && (
                <>
                  <Separator className="my-4" />
                  <div className="text-[9px] font-semibold tracking-[0.1em] text-muted-foreground">
                    JOIN REQUESTS
                  </div>
                  <ul className="m-0 list-none p-0">
                    {requests.map((request) => (
                      <li
                        className="flex items-center justify-between gap-3 pt-3 text-[10px] text-foreground"
                        key={request.id}
                      >
                        <span>{request.name} wants to join</span>
                        <Button
                          className="h-7 rounded-md px-2.5 text-[9px]"
                          size="sm"
                          variant="outline"
                          onClick={() => approveRequest(request)}
                        >
                          Let in
                        </Button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </CardContent>
          </Card>
          <p className="mt-4 px-1 text-[9px] leading-5 text-muted-foreground">
            {room.isAdmin
              ? 'Share the room name with someone to invite them.'
              : 'You are all set. The host will see you in the room.'}
          </p>

          <Button
            className="mt-5 h-11 w-full justify-between rounded-md border-foreground px-3.5 text-[11px] font-medium"
            onClick={() => {
              if (micReady) {
                toggleMute()
                return
              }
              void startMic().catch(() => {
                setMessage('Microphone access was denied.')
              })
            }}
            type="button"
            variant={micReady && isMuted ? 'outline' : 'default'}
          >
            <span className="flex items-center gap-2.5">
              {micReady && isMuted ? (
                <MicOff aria-hidden="true" className="size-4" />
              ) : (
                <Mic aria-hidden="true" className="size-4" />
              )}
              {!micReady
                ? 'Enable microphone'
                : isMuted
                  ? 'Unmute microphone'
                  : 'Mute microphone'}
            </span>
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </Button>

          {message && (
            <p className="mt-3 px-1 text-[10px] leading-relaxed text-muted-foreground" role="alert">
              {message}
            </p>
          )}

          {Object.entries(remoteStreams).map(([peerId, stream]) => (
            <audio
              key={peerId}
              autoPlay
              playsInline
              ref={(el) => {
                if (el && el.srcObject !== stream) el.srcObject = stream
              }}
            />
          ))}

        </section>

      ) : (
        <section className="grid flex-1 grid-cols-[minmax(0,1fr)_minmax(340px,430px)] content-center items-center gap-[clamp(3rem,9vw,8rem)] px-[5.3%] pb-[30px] pt-[72px] max-md:grid-cols-1 max-md:gap-8 max-md:px-0 max-md:pb-6 max-md:pt-12">
          <div className="pb-8 max-md:pb-0">
            <div className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground">
              <span className="pr-2 text-foreground">✳</span>A QUIETER KIND OF CALL
            </div>
            <h1 className="mb-5 mt-6 text-[clamp(2.6rem,5.3vw,4.125rem)] font-medium leading-[1.14] tracking-[-0.095em] text-foreground max-md:mb-3 max-md:mt-4 max-md:text-[clamp(2.4rem,11vw,3.5rem)]">
              Good talks
              <br />
              start <span className="text-muted-foreground">somewhere.</span>
            </h1>
            <p className="max-w-[390px] text-[13px] leading-[1.9] text-muted-foreground">
              Make a room, bring a friend, and let the conversation find its way. No accounts. No
              fuss.
            </p>
            <div className="mt-10 flex items-center gap-3 text-[9px] font-semibold tracking-[0.1em] text-muted-foreground max-md:mt-5">
              <span className="h-px w-[30px] bg-foreground" />
              JUST YOU, YOUR PEOPLE, AND A ROOM
            </div>
          </div>

          <Card className="gap-0 rounded-xl border-border p-0 shadow-sm">
            <CardHeader className="gap-1 px-6 pb-5 pt-6">
              <div className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground">
                GET TOGETHER
              </div>
              <CardTitle className="text-lg font-medium tracking-[-0.055em]">
                Make yourself at home.
              </CardTitle>
            </CardHeader>

            <CardContent className="px-6 pb-6">
              <Tabs
                value={mode}
                onValueChange={(value) => {
                  if (value === 'create' || value === 'join') {
                    setMode(value)
                    setMessage('')
                  }
                }}
              >
                <TabsList className="grid h-10 w-full grid-cols-2 rounded-md border border-border bg-muted p-1">
                  <TabsTrigger className="text-[10px]" value="create">
                    Create a room
                  </TabsTrigger>
                  <TabsTrigger className="text-[10px]" value="join">
                    Join a room
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              <form className="mt-6 flex flex-col" onSubmit={handleSubmit}>
                <Label
                  className="mb-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground"
                  htmlFor="username"
                >
                  YOUR NAME
                </Label>
                <Input
                  autoComplete="nickname"
                  className="mb-5 h-11 select-text rounded-md border-border px-3 text-[11px] shadow-none placeholder:text-muted-foreground/70 focus-visible:ring-2"
                  id="username"
                  maxLength={32}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="What should we call you?"
                  required
                  value={username}
                />
                <Label
                  className="mb-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground"
                  htmlFor="room-name"
                >
                  ROOM NAME
                </Label>
                <Input
                  autoComplete="off"
                  className="mb-5 h-11 select-text rounded-md border-border px-3 text-[11px] shadow-none placeholder:text-muted-foreground/70 focus-visible:ring-2"
                  id="room-name"
                  maxLength={48}
                  onChange={(event) => setRoomName(event.target.value)}
                  placeholder={mode === 'create' ? 'e.g. sunday-coffee' : 'Enter a room name'}
                  required
                  value={roomName}
                />
                {message && (
                  <p className="mb-3 text-[10px] leading-relaxed text-muted-foreground" role="alert">
                    {message}
                  </p>
                )}
                <Button
                  className="h-11 w-full justify-between rounded-md border-foreground px-3.5 text-[11px] font-medium"
                  disabled={!isConnected || isWaiting}
                  type="submit"
                >
                  {mode === 'create' ? 'Create your room' : 'Ask to join'}
                  <ArrowUpRight aria-hidden="true" className="size-4" />
                </Button>
              </form>

              {isWaiting ? (
                <div className="mt-4 flex items-center gap-2 text-[9px] text-muted-foreground" role="status">
                  <Circle aria-hidden="true" className="size-1.5 animate-pulse fill-current" />
                  <span>Waiting for the host to let you in...</span>
                  <Button
                    className="ml-auto h-auto px-0 text-[9px] text-foreground"
                    variant="link"
                    onClick={returnToEntry}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <p className="mt-4 text-center text-[9px] text-muted-foreground">
                  Rooms are temporary and close after 10 minutes.
                </p>
              )}
            </CardContent>
          </Card>

          <footer className="col-span-full flex justify-between border-t border-border pt-6 text-[9px] font-semibold tracking-[0.1em] text-muted-foreground max-md:col-span-1 max-md:pt-4 max-sm:text-[8px]">
            <span>SMALL ROOMS. GOOD COMPANY.</span>
            <span>NO SIGN-UP REQUIRED</span>
          </footer>
        </section>
      )}
    </main>
  )
}

export default App
