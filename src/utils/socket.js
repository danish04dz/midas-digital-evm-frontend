import { io } from 'socket.io-client';

const BASE = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace('/api', '')
  : 'http://localhost:5000';

export const socket = io(BASE, { autoConnect: true, reconnection: true, reconnectionDelay: 1000 });
