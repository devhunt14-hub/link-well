import { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer) {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function emitToUser(userId: string, event: string, data: unknown) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, data);
}

export function disconnectUserSockets(userId: string) {
  if (!ioInstance) return;
  const room = `user:${userId}`;
  ioInstance.to(room).emit('auth:force_logout', { reason: 'Your account status has changed.' });
  ioInstance.in(room).disconnectSockets(true);
}
