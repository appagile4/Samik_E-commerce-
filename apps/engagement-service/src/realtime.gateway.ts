import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { Permission, RequestUserContext, UserRole } from '@app/common';

@WebSocketGateway({ namespace: '/realtime', cors: { origin: '*' } })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        client.handshake.headers.authorization?.replace('Bearer ', '');
      if (!token) {
        client.disconnect(true);
        return;
      }
      const user = await this.jwtService.verifyAsync<RequestUserContext>(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      await client.join(`user:${user.userId}`);
      if (user.vendorId) await client.join(`vendor:${user.vendorId}`);
      if (user.deliveryPartnerId) await client.join(`partner:${user.deliveryPartnerId}`);
      if (
        user.role === UserRole.SUPER_ADMIN ||
        user.role === UserRole.DELIVERY_OPS_ADMIN ||
        user.role === UserRole.DELIVERY_OPS_MANAGER ||
        (Array.isArray(user.permissions) && user.permissions.includes(Permission.DELIVERY_MANAGE))
      ) {
        await client.join('admin:delivery-ops');
      }
    } catch {
      this.logger.warn(`Rejected unauthenticated WebSocket connection ${client.id}`);
      client.disconnect(true);
    }
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToPartner(partnerId: string, event: string, payload: unknown) {
    this.server?.to(`partner:${partnerId}`).emit(event, payload);
  }

  emitToDeliveryOpsAdmins(event: string, payload: unknown) {
    this.server?.to('admin:delivery-ops').emit(event, payload);
  }
}
