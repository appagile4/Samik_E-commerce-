import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as http2 from 'http2';
import * as path from 'path';
import axios from 'axios';
import { App, cert, getApps, initializeApp, ServiceAccount } from 'firebase-admin/app';
import { getMessaging, SendResponse } from 'firebase-admin/messaging';
import type { Model } from 'mongoose';
import type * as WebPushModule from 'web-push';
import { DevicePushToken, DevicePushTokenDocument } from './schemas/engagement.schemas';
import { validateActionUrl } from './notifications/notification-helpers';

export interface PushDispatchPayload {
  notificationId: string;
  eventId: string;
  title: string;
  body: string;
  recipientRole?: string | null;
  data?: Record<string, unknown>;
}

interface DispatchOutcome {
  attempted: number;
  accepted: number;
  providers: string[];
  messageIds: string[];
  expoTicketIds: string[];
  errors: string[];
  acceptedTokenIds: string[];
  deadTokens: Array<{ id: string; reason: string; errorCode?: string }>;
  failedTokens: Array<{ id: string; error: string }>;
}

@Injectable()
export class PushDispatcherService implements OnModuleInit {
  private readonly logger = new Logger(PushDispatcherService.name);
  private firebaseApp: App | null = null;
  private firebaseProjectId: string | null = null;
  private apnsPrivateKeyPem: string | null = null;
  private apnsKeyId = '';
  private apnsTeamId = '';
  private apnsBundleId = 'com.samik.app';
  private apnsProduction = false;
  private webPushReady = false;
  private webPushLib: typeof WebPushModule | null = null;

  constructor(
    @InjectModel(DevicePushToken.name)
    private readonly pushTokenModel: Model<DevicePushTokenDocument>,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.initFirebase();
    this.initApns();
    void this.initWebPush();
  }

  private resolveCredentialPath(rawPath: string): string {
    const trimmed = rawPath.trim();
    if (!trimmed) return '';
    return path.isAbsolute(trimmed) ? trimmed : path.resolve(process.cwd(), trimmed);
  }

  private initFirebase() {
    const rawPath = this.configService.get<string>('FIREBASE_SERVICE_ACCOUNT_PATH', '');
    const resolved = this.resolveCredentialPath(rawPath);
    if (!resolved || !fs.existsSync(resolved)) {
      this.logger.warn('Firebase Admin SDK credentials not found; FCM direct push disabled');
      return;
    }
    try {
      const rawJson = JSON.parse(fs.readFileSync(resolved, 'utf8')) as ServiceAccount & {
        project_id?: string;
      };
      const projectId =
        rawJson.projectId ||
        rawJson.project_id ||
        this.configService.get<string>('FIREBASE_PROJECT_ID', 'shopixo-dd5c8') ||
        'shopixo-dd5c8';
      const appName = 'shopixo-fcm';
      const existing = getApps().find((a) => a.name === appName);
      this.firebaseApp = existing ?? initializeApp({ credential: cert(rawJson) }, appName);
      this.firebaseProjectId = projectId;
      this.logger.log(`Firebase Admin FCM initialized (project=${projectId})`);
    } catch (err) {
      this.logger.warn(`Firebase Admin init failed: ${(err as Error).message}`);
    }
  }

  private initApns() {
    this.apnsKeyId = this.configService.get<string>('APNS_KEY_ID', '').trim();
    this.apnsTeamId = this.configService.get<string>('APNS_TEAM_ID', '').trim();
    this.apnsBundleId = this.configService.get<string>('APNS_BUNDLE_ID', 'com.samik.app').trim();
    const rawProd = this.configService.get<string | boolean>('APNS_PRODUCTION', false);
    this.apnsProduction = rawProd === true || String(rawProd).toLowerCase() === 'true';

    const rawPath = this.configService.get<string>('APNS_KEY_PATH', '');
    const resolved = this.resolveCredentialPath(rawPath);
    if (!resolved || !fs.existsSync(resolved) || !this.apnsKeyId) {
      this.logger.log('Apple APNs .p8 key not configured; direct APNs dispatch skipped');
      return;
    }

    try {
      this.apnsPrivateKeyPem = fs.readFileSync(resolved, 'utf8');
      if (this.apnsTeamId) {
        this.logger.log(
          `Apple APNs HTTP/2 initialized (keyId=${this.apnsKeyId}, bundle=${this.apnsBundleId})`,
        );
      } else {
        this.logger.warn(
          `Apple APNs .p8 loaded (keyId=${this.apnsKeyId}), waiting for APNS_TEAM_ID for direct APNs delivery; iOS Expo Push & FCM remain active`,
        );
      }
    } catch (err) {
      this.logger.warn(`Failed reading APNs .p8 file: ${(err as Error).message}`);
    }
  }

  private async initWebPush() {
    const publicKey = this.configService.get<string>('WEB_PUSH_PUBLIC_KEY', '').trim();
    const privateKey = this.configService.get<string>('WEB_PUSH_PRIVATE_KEY', '').trim();
    const subject = this.configService
      .get<string>('WEB_PUSH_SUBJECT', 'mailto:support@shopixo.com.np')
      .trim();
    if (!publicKey || !privateKey) {
      this.logger.log('Legacy Web Push VAPID keys not configured');
      return;
    }
    try {
      const dynamicImport = Function('specifier', 'return import(specifier)') as (
        specifier: string,
      ) => Promise<typeof WebPushModule & { default?: typeof WebPushModule }>;
      const mod = await dynamicImport('web-push');
      const wp = mod.default ?? mod;
      wp.setVapidDetails(subject, publicKey, privateKey);
      this.webPushLib = wp;
      this.webPushReady = true;
      this.logger.log('Legacy Web Push VAPID dispatcher initialized');
    } catch (err) {
      this.logger.warn(`Legacy Web Push VAPID setup skipped: ${(err as Error).message}`);
    }
  }

  getCapabilitySummary() {
    const fcmWebVapidKey =
      this.configService.get<string>('FIREBASE_WEB_VAPID_KEY', '').trim() || null;
    const legacyVapidKey =
      this.configService.get<string>('WEB_PUSH_PUBLIC_KEY', '').trim() || null;

    return {
      fcmConfigured: Boolean(this.firebaseApp),
      fcmProjectId: this.firebaseProjectId,
      fcmWebPushReady: Boolean(this.firebaseApp),
      fcmWebVapidKey,
      apnsKeyLoaded: Boolean(this.apnsPrivateKeyPem && this.apnsKeyId),
      apnsDirectReady: Boolean(this.apnsPrivateKeyPem && this.apnsKeyId && this.apnsTeamId),
      expoPushReady: true,
      webPushReady: Boolean(this.firebaseApp) || this.webPushReady,
      legacyWebPushReady: this.webPushReady,
      vapidPublicKey: fcmWebVapidKey || legacyVapidKey,
    };
  }

  private sanitizePushData(data?: Record<string, unknown>) {
    if (!data) return undefined;
    const blockedKeys = new Set([
      'customerPhone',
      'sellerPhone',
      'phone',
      'email',
      'dropAddress',
      'pickupOtp',
      'pickupOtpCode',
      'deliveryOtp',
      'password',
      'passwordHash',
      'internalNotes',
    ]);
    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (!blockedKeys.has(k)) {
        sanitized[k] = v;
      }
    }
    return sanitized;
  }

  private stringifyData(data?: Record<string, unknown>, notificationId?: string, eventId?: string) {
    const out: Record<string, string> = {};
    if (notificationId) out.notificationId = String(notificationId);
    if (eventId) out.eventId = String(eventId);
    const cleanData = this.sanitizePushData(data);
    if (cleanData) {
      for (const [k, v] of Object.entries(cleanData)) {
        if (v !== undefined && v !== null) {
          out[k] = typeof v === 'string' ? v : JSON.stringify(v);
        }
      }
    }
    return out;
  }

  private resolveSafeWebActionPath(data?: Record<string, unknown>): string {
    const raw =
      typeof data?.actionUrl === 'string'
        ? data.actionUrl
        : typeof data?.url === 'string'
          ? data.url
          : null;
    try {
      const safe = validateActionUrl(raw);
      if (safe && safe.startsWith('/')) {
        return safe;
      }
      if (safe) {
        const publicAppUrl = this.configService.get<string>('PUBLIC_APP_URL', '').trim();
        if (publicAppUrl) {
          const allowedOrigin = new URL(publicAppUrl).origin;
          const parsed = new URL(safe);
          if (parsed.origin === allowedOrigin) {
            return `${parsed.pathname}${parsed.search}${parsed.hash}`;
          }
        }
      }
    } catch {
      // fallback cleanly below
    }
    return '/notifications';
  }

  private buildHttpsWebLink(safePath: string): string | undefined {
    const publicAppUrl = this.configService.get<string>('PUBLIC_APP_URL', '').trim();
    if (!publicAppUrl || !publicAppUrl.startsWith('https://')) {
      return undefined;
    }
    try {
      return new URL(safePath, publicAppUrl).toString();
    } catch {
      return undefined;
    }
  }

  private isFatalFcmTokenError(code?: string): boolean {
    return (
      code === 'messaging/registration-token-not-registered' ||
      code === 'messaging/invalid-registration-token' ||
      code === 'messaging/mismatched-credential'
    );
  }

  private createApnsJwt(): string {
    const header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: this.apnsKeyId })).toString(
      'base64url',
    );
    const payload = Buffer.from(
      JSON.stringify({ iss: this.apnsTeamId, iat: Math.floor(Date.now() / 1000) }),
    ).toString('base64url');
    const signingInput = `${header}.${payload}`;
    const signature = crypto.sign('sha256', Buffer.from(signingInput), {
      key: this.apnsPrivateKeyPem!,
      dsaEncoding: 'ieee-p1363',
    });
    return `${signingInput}.${signature.toString('base64url')}`;
  }

  private async sendSingleApns(
    tokenDoc: DevicePushTokenDocument,
    msg: PushDispatchPayload,
  ): Promise<{ ok: boolean; skipped?: boolean; deadToken?: boolean; reason?: string }> {
    if (!this.apnsPrivateKeyPem || !this.apnsKeyId || !this.apnsTeamId) {
      return { ok: false, skipped: true };
    }
    const host = this.apnsProduction
      ? 'https://api.push.apple.com'
      : 'https://api.sandbox.push.apple.com';
    const jwt = this.createApnsJwt();
    const apnsPayload = JSON.stringify({
      aps: {
        alert: { title: msg.title, body: msg.body },
        sound: 'default',
        badge: 1,
        'mutable-content': 1,
      },
      ...(msg.data || {}),
      notificationId: msg.notificationId,
      eventId: msg.eventId,
    });

    return new Promise<{ ok: boolean; deadToken?: boolean; reason?: string }>((resolve) => {
      const client = http2.connect(host);
      client.on('error', (err) => {
        client.close();
        resolve({ ok: false, reason: err.message });
      });
      const req = client.request({
        ':method': 'POST',
        ':path': `/3/device/${tokenDoc.token}`,
        authorization: `bearer ${jwt}`,
        'apns-topic': this.apnsBundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'content-type': 'application/json',
      });
      let statusCode = 0;
      let rawBody = '';
      req.on('response', (headers) => {
        statusCode = Number(headers[':status'] || 0);
      });
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        rawBody += chunk;
      });
      req.on('end', () => {
        client.close();
        const dead =
          statusCode === 410 ||
          (statusCode === 400 && /BadDeviceToken|Unregistered/i.test(rawBody));
        resolve({
          ok: statusCode >= 200 && statusCode < 300,
          deadToken: dead,
          reason: dead ? rawBody || `APNs HTTP ${statusCode}` : undefined,
        });
      });
      req.on('error', (err) => {
        client.close();
        resolve({ ok: false, reason: err.message });
      });
      req.write(apnsPayload);
      req.end();
    });
  }

  private createEmptyOutcome(attempted = 0): DispatchOutcome {
    return {
      attempted,
      accepted: 0,
      providers: [],
      messageIds: [],
      expoTicketIds: [],
      errors: [],
      acceptedTokenIds: [],
      deadTokens: [],
      failedTokens: [],
    };
  }

  async checkExpoPushReceipts(
    ticketToToken: Array<{ ticketId: string; tokenId?: string; userId?: string }>,
  ): Promise<{
    deliveredTickets: string[];
    failedTickets: Array<{ ticketId: string; error: string; deadToken: boolean }>;
  }> {
    const deliveredTickets: string[] = [];
    const failedTickets: Array<{ ticketId: string; error: string; deadToken: boolean }> = [];
    const ticketIds = ticketToToken.map((t) => t.ticketId).filter(Boolean);
    if (ticketIds.length === 0) {
      return { deliveredTickets, failedTickets };
    }

    const expoAccessToken = this.configService.get<string>('EXPO_ACCESS_TOKEN', '').trim();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };
    if (expoAccessToken) {
      headers.Authorization = `Bearer ${expoAccessToken}`;
    }

    try {
      for (let i = 0; i < ticketIds.length; i += 100) {
        const chunkIds = ticketIds.slice(i, i + 100);
        const res = await axios.post<{
          data?: Record<
            string,
            { status: string; message?: string; details?: { error?: string; expoPushToken?: string } }
          >;
        }>('https://exp.host/--/api/v2/push/getReceipts', { ids: chunkIds }, { headers, timeout: 10_000 });

        const receiptsMap = res.data?.data || {};
        for (const ticketId of chunkIds) {
          const receipt = receiptsMap[ticketId];
          if (!receipt) continue;
          if (receipt.status === 'ok') {
            deliveredTickets.push(ticketId);
          } else {
            const code = receipt.details?.error || 'ExpoReceiptError';
            const msg = receipt.message || code;
            const deadToken = code === 'DeviceNotRegistered';
            failedTickets.push({ ticketId, error: msg, deadToken });
            if (deadToken && receipt.details?.expoPushToken) {
              await this.pushTokenModel
                .updateMany(
                  { token: receipt.details.expoPushToken },
                  {
                    $set: {
                      isActive: false,
                      tokenStatus: 'INVALID',
                      deviceStatus: 'REVOKED',
                      deactivatedAt: new Date(),
                      deactivationReason: 'DeviceNotRegistered (Expo Receipt)',
                      lastDeliveryStatus: 'INVALID_TOKEN',
                      lastError: msg,
                    },
                  },
                )
                .catch(() => undefined);
            }
          }
        }
      }
    } catch (err) {
      this.logger.debug(`Expo push receipt check deferred: ${(err as Error).message}`);
    }

    return { deliveredTickets, failedTickets };
  }

  private async dispatchMobileTokens(
    tokens: DevicePushTokenDocument[],
    payload: PushDispatchPayload,
    stringData: Record<string, string>,
  ): Promise<DispatchOutcome> {
    const outcome = this.createEmptyOutcome(tokens.length);

    const expoTokens = tokens.filter((t) => t.tokenType === 'EXPO');
    const expoCoveredDeviceKeys = new Set<string>();
    const expoAccessToken = this.configService.get<string>('EXPO_ACCESS_TOKEN', '').trim();
    if (expoTokens.length > 0) {
      outcome.providers.push('EXPO');
      const expoHeaders: Record<string, string> = {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      };
      if (expoAccessToken) {
        expoHeaders.Authorization = `Bearer ${expoAccessToken}`;
      }

      for (let i = 0; i < expoTokens.length; i += 100) {
        const chunk = expoTokens.slice(i, i + 100);
        try {
          const res = await axios.post<{
            data?: Array<{ id?: string; status: string; message?: string; details?: { error?: string } }>;
          }>(
            'https://exp.host/--/api/v2/push/send',
            chunk.map((t) => ({
              to: t.token,
              sound: 'default',
              title: payload.title,
              body: payload.body,
              data: {
                ...(this.sanitizePushData(payload.data) || {}),
                notificationId: payload.notificationId,
                eventId: payload.eventId,
              },
              priority: 'high',
              channelId: 'samik_orders',
              badge: 1,
              mutableContent: true,
              _contentAvailable: true,
            })),
            {
              headers: expoHeaders,
              timeout: 10000,
            },
          );
          const receipts = res.data?.data ?? [];
          receipts.forEach((r, idx) => {
            const tokDoc = chunk[idx];
            const tokId = String(tokDoc._id);
            if (r.status === 'ok') {
              outcome.accepted += 1;
              outcome.acceptedTokenIds.push(tokId);
              if (r.id) {
                outcome.messageIds.push(r.id);
                outcome.expoTicketIds.push(r.id);
              }
              const deviceKey = tokDoc.deviceId
                ? `${tokDoc.platform}:${tokDoc.deviceId}`
                : `${tokDoc.platform}:default`;
              expoCoveredDeviceKeys.add(deviceKey);
            } else if (r.details?.error === 'DeviceNotRegistered') {
              outcome.deadTokens.push({
                id: tokId,
                reason: r.message || 'DeviceNotRegistered',
                errorCode: 'DeviceNotRegistered',
              });
              outcome.errors.push(r.message || 'DeviceNotRegistered');
            } else {
              const msg = r.message || r.details?.error || 'Expo rejection';
              outcome.failedTokens.push({ id: tokId, error: msg });
              outcome.errors.push(msg);
            }
          });
        } catch (err) {
          outcome.errors.push(`Expo error: ${(err as Error).message}`);
        }
      }
    }

    const isCoveredByAcceptedExpo = (tokDoc: DevicePushTokenDocument): boolean => {
      if (expoCoveredDeviceKeys.size === 0) return false;
      const deviceKey = tokDoc.deviceId
        ? `${tokDoc.platform}:${tokDoc.deviceId}`
        : `${tokDoc.platform}:default`;
      return (
        expoCoveredDeviceKeys.has(deviceKey) ||
        expoCoveredDeviceKeys.has(`${tokDoc.platform}:default`)
      );
    };

    const fcmMobileTokens = tokens.filter(
      (t) => t.tokenType === 'FCM' && t.platform !== 'web' && !isCoveredByAcceptedExpo(t),
    );
    if (fcmMobileTokens.length > 0) {
      outcome.providers.push('FCM');
      if (!this.firebaseApp) {
        outcome.errors.push('FCM provider not configured on server');
      } else {
        try {
          const res = await getMessaging(this.firebaseApp).sendEachForMulticast({
            tokens: fcmMobileTokens.map((t) => t.token),
            notification: { title: payload.title, body: payload.body },
            data: stringData,
            android: {
              priority: 'high',
              notification: { channelId: 'samik_orders', sound: 'default', color: '#0049C9' },
            },
            apns: {
              payload: { aps: { sound: 'default', badge: 1, 'mutable-content': 1 } },
            },
          });
          outcome.accepted += res.successCount;
          res.responses.forEach((resp: SendResponse, idx: number) => {
            const tokId = String(fcmMobileTokens[idx]._id);
            if (resp.success) {
              outcome.acceptedTokenIds.push(tokId);
              if (resp.messageId) outcome.messageIds.push(resp.messageId);
            } else if (resp.error) {
              const code = resp.error.code;
              const msg = resp.error.message || code || 'FCM error';
              if (this.isFatalFcmTokenError(code)) {
                outcome.deadTokens.push({ id: tokId, reason: msg, errorCode: code });
              } else {
                outcome.failedTokens.push({ id: tokId, error: msg });
              }
              outcome.errors.push(msg);
            }
          });
        } catch (err) {
          outcome.errors.push(`FCM error: ${(err as Error).message}`);
        }
      }
    }

    const apnsTokens = tokens.filter(
      (t) => t.tokenType === 'APNS' && !isCoveredByAcceptedExpo(t),
    );
    if (apnsTokens.length > 0) {
      outcome.providers.push('APNS');
      if (!this.apnsPrivateKeyPem || !this.apnsKeyId || !this.apnsTeamId) {
        outcome.errors.push('APNs signing credentials not configured on server');
      } else {
        for (const tok of apnsTokens) {
          const tokId = String(tok._id);
          const res = await this.sendSingleApns(tok, payload);
          if (res.ok) {
            outcome.accepted += 1;
            outcome.acceptedTokenIds.push(tokId);
          } else if (res.deadToken) {
            outcome.deadTokens.push({
              id: tokId,
              reason: res.reason || 'APNs unregistered token',
              errorCode: 'APNS_UNREGISTERED',
            });
            outcome.errors.push(res.reason || 'APNs rejected token');
          } else {
            const msg = res.reason || 'APNs rejected token';
            outcome.failedTokens.push({ id: tokId, error: msg });
            outcome.errors.push(msg);
          }
        }
      }
    }

    return outcome;
  }

  private async dispatchWebTokens(
    tokens: DevicePushTokenDocument[],
    payload: PushDispatchPayload,
    stringData: Record<string, string>,
  ): Promise<DispatchOutcome> {
    const outcome = this.createEmptyOutcome(tokens.length);
    const safeActionPath = this.resolveSafeWebActionPath(payload.data);
    const httpsLink = this.buildHttpsWebLink(safeActionPath);

    // 1. Firebase Cloud Messaging Web SDK tokens (preferred)
    const fcmWebTokens = tokens.filter(
      (t) =>
        (t.platform === 'web' && t.tokenType === 'FCM') ||
        (t.tokenType === 'WEB_PUSH' && !t.subscription),
    );
    if (fcmWebTokens.length > 0) {
      outcome.providers.push('FCM_WEB');
      if (!this.firebaseApp) {
        outcome.errors.push('Firebase Admin SDK credentials not configured for FCM Web Push');
      } else {
        const imageUrl =
          typeof payload.data?.imageUrl === 'string' && payload.data.imageUrl.trim()
            ? payload.data.imageUrl.trim()
            : '';
        const priority =
          typeof payload.data?.priority === 'string' ? payload.data.priority : 'NORMAL';
        const webData = {
          ...stringData,
          title: payload.title,
          body: payload.body,
          tag: payload.eventId,
          icon: '/samik-icon.png',
          badge: '/samik-badge.png',
          actionUrl: safeActionPath,
          url: safeActionPath,
          ...(imageUrl ? { imageUrl } : {}),
        };

        // Send data-only payload + WebPush Urgency header so foreground uses onMessage cleanly
        // (zero duplicate banners with Socket.IO) and background uses firebase-messaging-sw.js once.
        for (let i = 0; i < fcmWebTokens.length; i += 500) {
          const chunk = fcmWebTokens.slice(i, i + 500);
          try {
            const res = await getMessaging(this.firebaseApp).sendEachForMulticast({
              tokens: chunk.map((t) => t.token),
              data: webData,
              webpush: {
                headers: {
                  Urgency: priority === 'URGENT' || priority === 'HIGH' ? 'high' : 'normal',
                  TTL: '86400',
                },
                ...(httpsLink ? { fcmOptions: { link: httpsLink } } : {}),
              },
            });
            outcome.accepted += res.successCount;
            res.responses.forEach((resp: SendResponse, idx: number) => {
              const tokId = String(chunk[idx]._id);
              if (resp.success) {
                outcome.acceptedTokenIds.push(tokId);
                if (resp.messageId) outcome.messageIds.push(resp.messageId);
              } else if (resp.error) {
                const code = resp.error.code;
                const msg = resp.error.message || code || 'FCM Web Push error';
                if (this.isFatalFcmTokenError(code)) {
                  outcome.deadTokens.push({ id: tokId, reason: msg, errorCode: code });
                } else {
                  outcome.failedTokens.push({ id: tokId, error: msg });
                }
                outcome.errors.push(msg);
              }
            });
          } catch (err) {
            outcome.errors.push(`FCM Web Push error: ${(err as Error).message}`);
          }
        }
      }
    }

    // 2. Legacy VAPID PushSubscription compatibility (if any browser holds a direct subscription)
    const legacyWebTokens = tokens.filter((t) => t.tokenType === 'WEB_PUSH' && Boolean(t.subscription));
    if (legacyWebTokens.length > 0) {
      outcome.providers.push('WEB_PUSH_VAPID');
      if (!this.webPushReady || !this.webPushLib) {
        outcome.errors.push('Legacy Web Push VAPID credentials are not configured');
      } else {
        for (const tok of legacyWebTokens) {
          const tokId = String(tok._id);
          try {
            const resp = await this.webPushLib.sendNotification(
              tok.subscription as unknown as WebPushModule.PushSubscription,
              JSON.stringify({
                title: payload.title,
                body: payload.body,
                tag: payload.eventId,
                icon: '/samik-icon.png',
                badge: '/samik-badge.png',
                image:
                  typeof payload.data?.imageUrl === 'string' ? payload.data.imageUrl : undefined,
                data: {
                  ...(payload.data || {}),
                  notificationId: payload.notificationId,
                  eventId: payload.eventId,
                  actionUrl: safeActionPath,
                },
              }),
            );
            outcome.accepted += 1;
            outcome.acceptedTokenIds.push(tokId);
            outcome.messageIds.push(`webpush-${resp.statusCode}`);
          } catch (err) {
            const statusCode = (err as { statusCode?: number })?.statusCode;
            const msg = (err as Error).message || 'Web Push error';
            if (statusCode === 404 || statusCode === 410) {
              outcome.deadTokens.push({
                id: tokId,
                reason: `HTTP ${statusCode}: ${msg}`,
                errorCode: `WEB_PUSH_${statusCode}`,
              });
            } else {
              outcome.failedTokens.push({ id: tokId, error: msg });
            }
            outcome.errors.push(msg);
          }
        }
      }
    }

    return outcome;
  }

  private async persistTokenDeliveryResults(outcome: DispatchOutcome): Promise<number> {
    const now = new Date();
    if (outcome.acceptedTokenIds.length > 0) {
      await this.pushTokenModel.updateMany(
        { _id: { $in: outcome.acceptedTokenIds } },
        { $set: { lastSeenAt: now, lastDeliveryStatus: 'PROVIDER_ACCEPTED', lastError: null } },
      );
    }

    let deactivated = 0;
    if (outcome.deadTokens.length > 0) {
      const deadIds = outcome.deadTokens.map((d) => d.id);
      const upd = await this.pushTokenModel.updateMany(
        { _id: { $in: deadIds } },
        {
          $set: {
            isActive: false,
            tokenStatus: 'INVALID',
            deactivatedAt: now,
            deactivationReason: outcome.deadTokens[0]?.errorCode || 'INVALID_TOKEN',
            lastDeliveryStatus: 'INVALID_TOKEN',
            lastError: outcome.deadTokens[0]?.reason || 'Token no longer registered',
          },
        },
      );
      deactivated = upd.modifiedCount;
    }

    for (const failed of outcome.failedTokens) {
      await this.pushTokenModel.updateOne(
        { _id: failed.id },
        { $set: { lastDeliveryStatus: 'FAILED', lastError: failed.error.slice(0, 300) } },
      );
    }

    return deactivated;
  }

  async sendToUser(
    userId: string,
    payload: PushDispatchPayload,
    allowedScopes: Array<'PUSH' | 'WEB_PUSH'> = ['PUSH', 'WEB_PUSH'],
  ) {
    if (allowedScopes.length === 0) {
      return { attempted: 0, delivered: 0, deactivated: 0, channels: [] as string[] };
    }

    const scopeClauses: Array<Record<string, unknown>> = [];
    if (allowedScopes.includes('PUSH')) {
      scopeClauses.push({
        platform: { $in: ['android', 'ios'] },
        tokenType: { $in: ['EXPO', 'FCM', 'APNS'] },
      });
    }
    if (allowedScopes.includes('WEB_PUSH')) {
      scopeClauses.push({
        $or: [{ platform: 'web' }, { tokenType: 'WEB_PUSH' }],
      });
    }

    const tokenFilter: Record<string, unknown> = { userId, isActive: true, $or: scopeClauses };
    if (payload.recipientRole) {
      tokenFilter.$and = [
        { $or: [{ role: payload.recipientRole.toUpperCase() }, { role: null }, { role: { $exists: false } }] },
      ];
    }

    const tokens = (await this.pushTokenModel
      .find(tokenFilter)
      .lean()) as unknown as DevicePushTokenDocument[];

    if (tokens.length === 0) {
      return {
        attempted: 0,
        delivered: 0,
        deactivated: 0,
        channels: [] as string[],
        expoTicketId: null as string | null,
      };
    }

    const stringData = this.stringifyData(payload.data, payload.notificationId, payload.eventId);
    const mobileTokens = tokens.filter((t) => t.platform !== 'web' && t.tokenType !== 'WEB_PUSH');
    const webTokens = tokens.filter((t) => t.platform === 'web' || t.tokenType === 'WEB_PUSH');

    const [mobileOutcome, webOutcome] = await Promise.all([
      mobileTokens.length > 0
        ? this.dispatchMobileTokens(mobileTokens, payload, stringData)
        : Promise.resolve(this.createEmptyOutcome()),
      webTokens.length > 0
        ? this.dispatchWebTokens(webTokens, payload, stringData)
        : Promise.resolve(this.createEmptyOutcome()),
    ]);

    const combined: DispatchOutcome = {
      attempted: mobileOutcome.attempted + webOutcome.attempted,
      accepted: mobileOutcome.accepted + webOutcome.accepted,
      providers: Array.from(new Set([...mobileOutcome.providers, ...webOutcome.providers])),
      messageIds: [...mobileOutcome.messageIds, ...webOutcome.messageIds],
      expoTicketIds: [...mobileOutcome.expoTicketIds, ...webOutcome.expoTicketIds],
      errors: [...mobileOutcome.errors, ...webOutcome.errors],
      acceptedTokenIds: [...mobileOutcome.acceptedTokenIds, ...webOutcome.acceptedTokenIds],
      deadTokens: [...mobileOutcome.deadTokens, ...webOutcome.deadTokens],
      failedTokens: [...mobileOutcome.failedTokens, ...webOutcome.failedTokens],
    };

    const deactivated = await this.persistTokenDeliveryResults(combined);

    return {
      attempted: combined.attempted,
      delivered: combined.accepted,
      deactivated,
      channels: combined.providers,
      expoTicketId: combined.expoTicketIds[0] ?? null,
    };
  }

  async sendToUserChannelDetailed(
    userId: string,
    channelScope: 'PUSH' | 'WEB_PUSH',
    payload: PushDispatchPayload,
  ): Promise<{
    status: 'PROVIDER_ACCEPTED' | 'FAILED' | 'SKIPPED';
    provider: string;
    providerMessageId: string | null;
    expoTicketId: string | null;
    attempted: number;
    acceptedCount: number;
    deactivated: number;
    failureReason: string | null;
  }> {
    const filter: Record<string, unknown> =
      channelScope === 'WEB_PUSH'
        ? { userId, isActive: true, $or: [{ platform: 'web' }, { tokenType: 'WEB_PUSH' }] }
        : {
            userId,
            isActive: true,
            platform: { $in: ['android', 'ios'] },
            tokenType: { $in: ['EXPO', 'FCM', 'APNS'] },
          };
    if (payload.recipientRole) {
      filter.$and = [
        { $or: [{ role: payload.recipientRole.toUpperCase() }, { role: null }, { role: { $exists: false } }] },
      ];
    }

    const tokens = (await this.pushTokenModel
      .find(filter)
      .lean()) as unknown as DevicePushTokenDocument[];

    if (tokens.length === 0) {
      return {
        status: 'SKIPPED',
        provider: channelScope,
        providerMessageId: null,
        expoTicketId: null,
        attempted: 0,
        acceptedCount: 0,
        deactivated: 0,
        failureReason:
          channelScope === 'WEB_PUSH'
            ? 'No active Web Push subscription registered'
            : 'No active mobile push token registered',
      };
    }

    const stringData = this.stringifyData(payload.data, payload.notificationId, payload.eventId);
    const outcome =
      channelScope === 'WEB_PUSH'
        ? await this.dispatchWebTokens(tokens, payload, stringData)
        : await this.dispatchMobileTokens(tokens, payload, stringData);

    const deactivated = await this.persistTokenDeliveryResults(outcome);
    const provider = Array.from(new Set(outcome.providers)).join('+') || channelScope;

    if (outcome.accepted > 0) {
      return {
        status: 'PROVIDER_ACCEPTED',
        provider,
        providerMessageId: outcome.messageIds[0] ?? null,
        expoTicketId: outcome.expoTicketIds[0] ?? null,
        attempted: outcome.attempted,
        acceptedCount: outcome.accepted,
        deactivated,
        failureReason: outcome.errors.length > 0 ? outcome.errors.slice(0, 2).join('; ') : null,
      };
    }

    return {
      status: 'FAILED',
      provider,
      providerMessageId: null,
      expoTicketId: null,
      attempted: outcome.attempted,
      acceptedCount: 0,
      deactivated,
      failureReason: outcome.errors[0] || 'Push provider failed to accept message',
    };
  }
}
