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

export interface PushDispatchPayload {
  notificationId: string;
  eventId: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class PushDispatcherService implements OnModuleInit {
  private readonly logger = new Logger(PushDispatcherService.name);
  private firebaseApp: App | null = null;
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
      const json = JSON.parse(fs.readFileSync(resolved, 'utf8')) as ServiceAccount;
      const appName = 'shopixo-fcm';
      const existing = getApps().find((a) => a.name === appName);
      this.firebaseApp =
        existing ??
        initializeApp(
          { credential: cert(json) },
          appName,
        );
      this.logger.log(`Firebase Admin FCM initialized (project=${json.projectId || 'shopixo-dd5c8'})`);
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
        this.logger.log(`Apple APNs HTTP/2 initialized (keyId=${this.apnsKeyId}, bundle=${this.apnsBundleId})`);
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
    const subject = this.configService.get<string>('WEB_PUSH_SUBJECT', 'mailto:support@shopixo.com.np').trim();
    if (!publicKey || !privateKey) {
      this.logger.log('Web Push VAPID keys not configured');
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
      this.logger.log('Web Push VAPID dispatcher initialized');
    } catch (err) {
      this.logger.warn(`Web Push VAPID setup skipped: ${(err as Error).message}`);
    }
  }

  getCapabilitySummary() {
    return {
      fcmConfigured: Boolean(this.firebaseApp),
      apnsKeyLoaded: Boolean(this.apnsPrivateKeyPem && this.apnsKeyId),
      apnsDirectReady: Boolean(this.apnsPrivateKeyPem && this.apnsKeyId && this.apnsTeamId),
      expoPushReady: true,
      webPushReady: this.webPushReady,
      vapidPublicKey: this.configService.get<string>('WEB_PUSH_PUBLIC_KEY', '').trim() || null,
    };
  }

  private stringifyData(data?: Record<string, unknown>, notificationId?: string, eventId?: string) {
    const out: Record<string, string> = {};
    if (notificationId) out.notificationId = String(notificationId);
    if (eventId) out.eventId = String(eventId);
    if (data) {
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined && v !== null) {
          out[k] = typeof v === 'string' ? v : JSON.stringify(v);
        }
      }
    }
    return out;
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

  private async sendSingleApns(tokenDoc: DevicePushTokenDocument, msg: PushDispatchPayload) {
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

    return new Promise<{ ok: boolean; deadToken?: boolean }>((resolve) => {
      const client = http2.connect(host);
      client.on('error', () => {
        client.close();
        resolve({ ok: false });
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
        resolve({ ok: statusCode >= 200 && statusCode < 300, deadToken: dead });
      });
      req.on('error', () => {
        client.close();
        resolve({ ok: false });
      });
      req.write(apnsPayload);
      req.end();
    });
  }

  async sendToUser(userId: string, payload: PushDispatchPayload) {
    const tokens = await this.pushTokenModel.find({ userId, isActive: true }).lean();
    if (tokens.length === 0) {
      return { attempted: 0, delivered: 0, deactivated: 0, channels: [] as string[] };
    }

    let delivered = 0;
    let deactivated = 0;
    const channels = new Set<string>();
    const deadTokenIds: string[] = [];

    const stringData = this.stringifyData(payload.data, payload.notificationId, payload.eventId);

    const expoTokens = tokens.filter((t) => t.tokenType === 'EXPO');
    if (expoTokens.length > 0) {
      channels.add('EXPO');
      try {
        const messages = expoTokens.map((t) => ({
          to: t.token,
          sound: 'default',
          title: payload.title,
          body: payload.body,
          data: { ...(payload.data || {}), notificationId: payload.notificationId },
          priority: 'high',
          channelId: 'samik_orders',
        }));
        const res = await axios.post<{
          data?: Array<{ status: string; details?: { error?: string } }>;
        }>('https://exp.host/--/api/v2/push/send', messages, {
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          timeout: 8000,
        });
        const receipts = res.data?.data ?? [];
        receipts.forEach((r, idx) => {
          if (r.status === 'ok') {
            delivered += 1;
          } else if (r.details?.error === 'DeviceNotRegistered') {
            deadTokenIds.push(String(expoTokens[idx]._id));
          }
        });
      } catch (err) {
        this.logger.warn(`Expo Push send failed: ${(err as Error).message}`);
      }
    }

    const fcmTokens = tokens.filter((t) => t.tokenType === 'FCM');
    if (fcmTokens.length > 0 && this.firebaseApp) {
      channels.add('FCM');
      try {
        const messaging = getMessaging(this.firebaseApp);
        const res = await messaging.sendEachForMulticast({
          tokens: fcmTokens.map((t) => t.token),
          notification: {
            title: payload.title,
            body: payload.body,
          },
          data: stringData,
          android: {
            priority: 'high',
            notification: {
              channelId: 'samik_orders',
              sound: 'default',
              color: '#0049C9',
            },
          },
          apns: {
            payload: {
              aps: {
                sound: 'default',
                badge: 1,
                'mutable-content': 1,
              },
            },
          },
        });
        delivered += res.successCount;
        res.responses.forEach((resp: SendResponse, idx: number) => {
          const code = resp.error?.code;
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            deadTokenIds.push(String(fcmTokens[idx]._id));
          }
        });
      } catch (err) {
        this.logger.warn(`Firebase FCM send failed: ${(err as Error).message}`);
      }
    }

    const apnsTokens = tokens.filter((t) => t.tokenType === 'APNS');
    if (apnsTokens.length > 0) {
      channels.add('APNS');
      for (const tok of apnsTokens) {
        const res = await this.sendSingleApns(tok as DevicePushTokenDocument, payload);
        if (res.ok) delivered += 1;
        if ('deadToken' in res && res.deadToken) deadTokenIds.push(String(tok._id));
      }
    }

    const webPushTokens = tokens.filter((t) => t.tokenType === 'WEB_PUSH' && t.subscription);
    if (webPushTokens.length > 0 && this.webPushReady && this.webPushLib) {
      channels.add('WEB_PUSH');
      for (const tok of webPushTokens) {
        try {
          await this.webPushLib.sendNotification(
            tok.subscription as unknown as WebPushModule.PushSubscription,
            JSON.stringify({
              title: payload.title,
              body: payload.body,
              tag: payload.eventId,
              data: { ...(payload.data || {}), notificationId: payload.notificationId },
            }),
          );
          delivered += 1;
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            deadTokenIds.push(String(tok._id));
          }
        }
      }
    }

    if (deadTokenIds.length > 0) {
      const upd = await this.pushTokenModel.updateMany(
        { _id: { $in: deadTokenIds } },
        { $set: { isActive: false } },
      );
      deactivated = upd.modifiedCount;
    }

    return {
      attempted: tokens.length,
      delivered,
      deactivated,
      channels: Array.from(channels),
    };
  }
}
