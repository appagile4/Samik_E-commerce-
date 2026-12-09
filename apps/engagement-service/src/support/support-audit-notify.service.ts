import { BadGatewayException, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  Permission,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { EngagementService } from '../engagement.service';
import {
  SupportActivityLog,
  SupportActivityLogDocument,
} from './support.schemas';

@Injectable()
export class SupportAuditNotifyService {
  private readonly logger = new Logger(SupportAuditNotifyService.name);

  constructor(
    @InjectModel(SupportActivityLog.name)
    private readonly activityLogModel: Model<SupportActivityLogDocument>,
    private readonly configService: ConfigService,
    private readonly rabbitmq: RabbitmqService,
    @Optional() private readonly engagementService?: EngagementService,
  ) {}

  async recordActivity(params: {
    actorId: string;
    actorRole: string;
    actorDepartment?: string;
    action: string;
    targetType: string;
    targetId: string;
    ticketId?: string;
    beforeData?: Record<string, unknown> | null;
    afterData?: Record<string, unknown> | null;
    reason?: string;
    ipAddress?: string;
  }) {
    try {
      await this.activityLogModel.create({
        actorId: params.actorId,
        actorRole: params.actorRole,
        actorDepartment: params.actorDepartment,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId,
        ticketId: params.ticketId,
        beforeData: params.beforeData ?? null,
        afterData: params.afterData ?? null,
        reason: params.reason,
        ipAddress: params.ipAddress,
      });
    } catch (err) {
      this.logger.warn(`Failed to write support activity log: ${(err as Error).message}`);
    }
  }

  buildInternalHeaders(actor?: RequestUserContext) {
    const internalSecret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    const systemCtx: RequestUserContext = actor ?? {
      userId: 'system-support-ops',
      email: 'support-ops@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const encoded = Buffer.from(JSON.stringify(systemCtx), 'utf8').toString('base64');
    const signature = CryptoSecurityUtil.hmacHash(encoded, internalSecret);
    return {
      'x-internal-user-context': encoded,
      'x-internal-signature': signature,
      'x-internal-service-caller': 'engagement-service',
      'content-type': 'application/json',
    };
  }

  async callIdentityInternal<T>(
    method: 'POST' | 'PATCH' | 'GET',
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const baseUrl = this.configService.get<string>('IDENTITY_SERVICE_URL', 'http://localhost:3001');
    try {
      const res = await axios.request<{ data?: T } & T>({
        method,
        url: `${baseUrl}${path}`,
        data: body,
        headers: this.buildInternalHeaders(),
        timeout: 8000,
      });
      return (res.data?.data ?? res.data) as T;
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const msg =
          (err.response?.data as { message?: string })?.message ||
          err.message ||
          'Identity provisioning request failed';
        throw new BadGatewayException(msg);
      }
      throw err;
    }
  }

  async fetchUpstreamInternal<T = unknown>(
    serviceEnvKey: string,
    defaultUrl: string,
    path: string,
    actor?: RequestUserContext,
  ): Promise<T | null> {
    const baseUrl = this.configService.get<string>(serviceEnvKey, defaultUrl);
    try {
      const res = await axios.get<{ data?: T } & T>(`${baseUrl}${path}`, {
        headers: this.buildInternalHeaders(actor),
        timeout: 6000,
      });
      return (res.data?.data ?? res.data) as T;
    } catch (err) {
      this.logger.debug(`Optional upstream lookup ${serviceEnvKey}${path}: ${(err as Error).message}`);
      return null;
    }
  }

  async dispatchSupportNotification(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const eventId = `sup-${eventName}-${randomUUID()}`;
    await this.rabbitmq
      .publish(eventName, payload, { producer: 'engagement-service' })
      .catch((err) => this.logger.debug(`MQ support notification skipped: ${(err as Error).message}`));

    if (this.engagementService) {
      await this.engagementService
        .processNotificationEvent(eventId, eventName, payload)
        .catch((err) => this.logger.warn(`In-app notification dispatch warn: ${(err as Error).message}`));
    }
  }
}
