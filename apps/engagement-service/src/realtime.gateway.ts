import { Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Types, type Model } from 'mongoose';
import type { Server, Socket } from 'socket.io';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { RedisService } from '@app/redis';
import { Notification, NotificationDocument } from './schemas/engagement.schemas';

@WebSocketGateway({ namespace: '/realtime', cors: { origin: '*' } })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectModel(Notification.name)
    private readonly notificationModel?: Model<NotificationDocument>,
    @Optional()
    private readonly redis?: RedisService,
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
      const user = await this.jwtService.verifyAsync<
        RequestUserContext & { sessionId?: string; supportDepartment?: string }
      >(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      if (!user?.userId || !user?.role) {
        client.disconnect(true);
        return;
      }

      if (user.sessionId && this.redis?.client.status === 'ready') {
        const revoked = await this.redis.client
          .get(`auth:session:revoked:${user.sessionId}`)
          .catch(() => null);
        if (revoked) {
          this.logger.warn(`Rejected revoked session WebSocket ${user.sessionId}`);
          client.disconnect(true);
          return;
        }
      }

      let verifiedRole = user.role;
      let verifiedDept: string | null = user.supportDepartment || null;
      let resolvedDeliveryPartnerId: string | null = user.deliveryPartnerId || null;
      if (this.notificationModel?.db?.collection && Types.ObjectId.isValid(user.userId)) {
        const dbUser = await this.notificationModel.db
          .collection('identity_users')
          .findOne(
            { _id: new Types.ObjectId(user.userId) },
            {
              projection: {
                role: 1,
                isActive: 1,
                isSuspended: 1,
                accountStatus: 1,
                supportDepartment: 1,
                deliveryPartnerId: 1,
              },
            },
          )
          .catch(() => null);
        if (dbUser) {
          const accStatus = String(dbUser.accountStatus || '').toUpperCase();
          if (
            dbUser.isActive === false ||
            dbUser.isSuspended === true ||
            accStatus === 'SUSPENDED' ||
            accStatus === 'DEACTIVATED'
          ) {
            this.logger.warn(`Rejected inactive/suspended WebSocket user ${user.userId}`);
            client.disconnect(true);
            return;
          }
          if (typeof dbUser.role === 'string' && dbUser.role.trim()) {
            verifiedRole = dbUser.role.trim() as UserRole;
          }
          if (typeof dbUser.supportDepartment === 'string' && dbUser.supportDepartment.trim()) {
            verifiedDept = dbUser.supportDepartment.trim().toUpperCase();
          }
          if (typeof dbUser.deliveryPartnerId === 'string' && dbUser.deliveryPartnerId.trim()) {
            resolvedDeliveryPartnerId = dbUser.deliveryPartnerId.trim();
          }
        }
        if (
          verifiedRole === UserRole.DELIVERY_PARTNER &&
          !resolvedDeliveryPartnerId
        ) {
          const partnerDoc = await this.notificationModel.db
            .collection('logistics_delivery_partners')
            .findOne(
              { userId: user.userId },
              { projection: { _id: 1 } },
            )
            .catch(() => null);
          if (partnerDoc?._id) {
            resolvedDeliveryPartnerId = String(partnerDoc._id);
          }
        }
      }

      client.data = {
        userId: user.userId,
        role: verifiedRole,
        deliveryPartnerId: resolvedDeliveryPartnerId,
        sessionId: user.sessionId || null,
      };

      await client.join(`user:${user.userId}`);
      await client.join(`role:${verifiedRole}`);

      if (verifiedRole === UserRole.VENDOR && user.vendorId) {
        await client.join(`vendor:${user.vendorId}`);
        await client.join(`seller:${user.vendorId}`);
      }
      if (verifiedRole === UserRole.DELIVERY_PARTNER && resolvedDeliveryPartnerId) {
        await client.join(`partner:${resolvedDeliveryPartnerId}`);
        await client.join(`delivery-partner:${resolvedDeliveryPartnerId}`);
      }
      if (
        [
          UserRole.SUPPORT_AGENT,
          UserRole.SUPPORT_MANAGER,
          UserRole.CUSTOMER_SUPPORT,
          UserRole.SELLER_SUPPORT,
          UserRole.DELIVERY_SUPPORT_EXECUTIVE,
        ].includes(verifiedRole as UserRole)
      ) {
        await client.join(`support-agent:${user.userId}`);
        if (verifiedDept) {
          await client.join(`support-dept:${verifiedDept}`);
        }
      }
      if (
        verifiedRole === UserRole.SUPER_ADMIN ||
        verifiedRole === UserRole.STAFF_ADMIN ||
        verifiedRole === UserRole.OPERATIONS_ADMIN ||
        verifiedRole === UserRole.DELIVERY_OPS_ADMIN ||
        verifiedRole === UserRole.DELIVERY_OPS_MANAGER
      ) {
        await client.join(`admin:${user.userId}`);
      }
      if (
        verifiedRole === UserRole.SUPER_ADMIN ||
        verifiedRole === UserRole.DELIVERY_OPS_ADMIN ||
        verifiedRole === UserRole.DELIVERY_OPS_MANAGER ||
        (Array.isArray(user.permissions) && user.permissions.includes(Permission.DELIVERY_MANAGE))
      ) {
        await client.join('admin:delivery-ops');
      }
    } catch {
      this.logger.warn(`Rejected unauthenticated WebSocket connection ${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    if (client.data?.userId) {
      this.logger.debug(`Socket ${client.id} disconnected (${client.data.userId})`);
    }
  }

  @SubscribeMessage('join')
  rejectJoin(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown) {
    this.logger.warn(
      `Blocked unauthorized client 'join' room attempt by user=${client.data?.userId || 'unknown'} payload=${JSON.stringify(payload || {})}`,
    );
    const denial = { rejected: true, event: 'join', errorCode: 'CLIENT_ROOM_JOIN_FORBIDDEN' };
    client.emit('error', denial);
    return denial;
  }

  @SubscribeMessage('joinRoom')
  rejectJoinRoom(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown) {
    this.logger.warn(
      `Blocked unauthorized client 'joinRoom' attempt by user=${client.data?.userId || 'unknown'} payload=${JSON.stringify(payload || {})}`,
    );
    const denial = { rejected: true, event: 'joinRoom', errorCode: 'CLIENT_ROOM_JOIN_FORBIDDEN' };
    client.emit('error', denial);
    return denial;
  }

  @SubscribeMessage('subscribe')
  rejectSubscribe(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown) {
    this.logger.warn(
      `Blocked unauthorized client 'subscribe' attempt by user=${client.data?.userId || 'unknown'} payload=${JSON.stringify(payload || {})}`,
    );
    const denial = { rejected: true, event: 'subscribe', errorCode: 'CLIENT_ROOM_JOIN_FORBIDDEN' };
    client.emit('error', denial);
    return denial;
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToRole(role: string, event: string, payload: unknown) {
    this.server?.to(`role:${role}`).emit(event, payload);
  }

  emitToPartner(partnerId: string, event: string, payload: unknown) {
    this.server?.to(`partner:${partnerId}`).emit(event, payload);
  }

  emitToVendor(vendorId: string, event: string, payload: unknown) {
    this.server?.to(`vendor:${vendorId}`).emit(event, payload);
  }

  emitToSupportAgent(agentId: string, event: string, payload: unknown) {
    this.server?.to(`support-agent:${agentId}`).emit(event, payload);
  }

  emitToDeliveryOpsAdmins(event: string, payload: unknown) {
    this.server?.to('admin:delivery-ops').emit(event, payload);
  }

  async disconnectUserSockets(userId: string, reason = 'SESSION_ENDED'): Promise<number> {
    if (!this.server || !userId) return 0;
    const sockets = await this.server.in(`user:${userId}`).fetchSockets().catch(() => []);
    for (const sock of sockets) {
      sock.emit('session:terminated', { reason });
      sock.disconnect(true);
    }
    return sockets.length;
  }

  async disconnectSessionSockets(
    userId: string,
    sessionId?: string | null,
    reason = 'LOGOUT',
  ): Promise<number> {
    if (!this.server || !userId) return 0;
    const sockets = await this.server.in(`user:${userId}`).fetchSockets().catch(() => []);
    let disconnected = 0;
    for (const sock of sockets) {
      if (!sessionId || sock.data?.sessionId === sessionId) {
        sock.emit('session:terminated', { reason });
        sock.disconnect(true);
        disconnected += 1;
      }
    }
    return disconnected;
  }
}
