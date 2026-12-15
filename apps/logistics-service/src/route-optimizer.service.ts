import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHash } from 'crypto';
import { RedisService } from '@app/redis';

export interface RouteWaypoint {
  lat: number;
  lng: number;
  label?: string;
}

export interface OptimizedRouteResult {
  distanceKm: number;
  durationMin: number;
  polyline: string | null;
  optimizedOrder: number[];
  provider: 'GOOGLE_ROUTES' | 'OSRM' | 'HAVERSINE';
}

@Injectable()
export class RouteOptimizerService {
  private readonly logger = new Logger(RouteOptimizerService.name);

  constructor(
    private readonly configService: ConfigService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (d: number) => (d * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(3));
  }

  isPointInZone(
    lat: number,
    lng: number,
    zone: {
      centerLat: number;
      centerLng: number;
      radiusKm: number;
      polygonCoords?: Array<{ lat: number; lng: number }>;
    },
  ): boolean {
    if (Array.isArray(zone.polygonCoords) && zone.polygonCoords.length >= 3) {
      let inside = false;
      const poly = zone.polygonCoords;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].lat;
        const yi = poly[i].lng;
        const xj = poly[j].lat;
        const yj = poly[j].lng;
        const intersect =
          yi > lng !== yj > lng && lat < ((xj - xi) * (lng - yi)) / (yj - yi || 1e-12) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    }
    return this.haversineKm(lat, lng, zone.centerLat, zone.centerLng) <= Math.max(0.5, zone.radiusKm);
  }

  async computeRoute(
    origin: RouteWaypoint,
    destination: RouteWaypoint,
    intermediates: RouteWaypoint[] = [],
  ): Promise<OptimizedRouteResult> {
    const cacheInput = JSON.stringify({ origin, destination, intermediates });
    const cacheKey = `route:opt:${createHash('sha1').update(cacheInput).digest('hex')}`;
    if (this.redis) {
      try {
        const cached = await this.redis.getJson<OptimizedRouteResult>(cacheKey);
        if (cached) return cached;
      } catch {
        // cache miss fallback
      }
    }

    const googleKey = this.configService.get<string>('GOOGLE_MAPS_SERVER_API_KEY', '').trim();
    if (googleKey && !googleKey.startsWith('your_')) {
      try {
        const res = await axios.post<{
          routes?: Array<{
            distanceMeters?: number;
            duration?: string;
            polyline?: { encodedPolyline?: string };
            optimizedIntermediateWaypointIndex?: number[];
          }>;
        }>(
          'https://routes.googleapis.com/directions/v2:computeRoutes',
          {
            origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
            destination: {
              location: { latLng: { latitude: destination.lat, longitude: destination.lng } },
            },
            intermediates: intermediates.map((w) => ({
              location: { latLng: { latitude: w.lat, longitude: w.lng } },
            })),
            travelMode: 'TWO_WHEELER',
            routingPreference: 'TRAFFIC_AWARE',
            optimizeWaypointOrder: intermediates.length > 1,
          },
          {
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': googleKey,
              'X-Goog-FieldMask':
                'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.optimizedIntermediateWaypointIndex',
            },
            timeout: 4000,
          },
        );
        const route = res.data?.routes?.[0];
        if (route) {
          const durationSec = Number(String(route.duration || '0s').replace(/[^0-9.]/g, '')) || 600;
          const out: OptimizedRouteResult = {
            distanceKm: Number(((route.distanceMeters || 0) / 1000).toFixed(2)),
            durationMin: Math.max(1, Math.round(durationSec / 60)),
            polyline: route.polyline?.encodedPolyline ?? null,
            optimizedOrder:
              route.optimizedIntermediateWaypointIndex ?? intermediates.map((_, i) => i),
            provider: 'GOOGLE_ROUTES',
          };
          await this.redis?.setJson(cacheKey, out, 600).catch(() => undefined);
          return out;
        }
      } catch (err) {
        this.logger.warn(`Google Routes API fallback to OSRM/Haversine: ${(err as Error).message}`);
      }
    }

    const osrmBase = this.configService.get<string>('ROUTING_OSRM_BASE_URL', '').trim();
    if (osrmBase && intermediates.length === 0) {
      try {
        const coords = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
        const res = await axios.get<{
          routes?: Array<{ distance?: number; duration?: number; geometry?: string }>;
        }>(`${osrmBase.replace(/\/$/, '')}/route/v1/driving/${coords}?overview=full`, {
          timeout: 3000,
        });
        const r = res.data?.routes?.[0];
        if (r && typeof r.distance === 'number') {
          const out: OptimizedRouteResult = {
            distanceKm: Number((r.distance / 1000).toFixed(2)),
            durationMin: Math.max(1, Math.round((r.duration || 600) / 60)),
            polyline: typeof r.geometry === 'string' ? r.geometry : null,
            optimizedOrder: [],
            provider: 'OSRM',
          };
          await this.redis?.setJson(cacheKey, out, 600).catch(() => undefined);
          return out;
        }
      } catch {
        // fallback cleanly to Haversine
      }
    }

    // Nearest-neighbor waypoint ordering + road factor fallback
    const ordered: number[] = [];
    const remaining = intermediates.map((_, i) => i);
    let curr = origin;
    let totalKm = 0;

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestKm = Number.MAX_SAFE_INTEGER;
      for (let i = 0; i < remaining.length; i++) {
        const w = intermediates[remaining[i]];
        const d = this.haversineKm(curr.lat, curr.lng, w.lat, w.lng);
        if (d < bestKm) {
          bestKm = d;
          bestIdx = i;
        }
      }
      const pickedIndex = remaining.splice(bestIdx, 1)[0];
      ordered.push(pickedIndex);
      totalKm += bestKm;
      curr = intermediates[pickedIndex];
    }

    totalKm += this.haversineKm(curr.lat, curr.lng, destination.lat, destination.lng);
    const roadKm = Number((totalKm * 1.25).toFixed(2));
    const fallbackOut: OptimizedRouteResult = {
      distanceKm: roadKm,
      durationMin: Math.max(4, Math.round((roadKm / 22) * 60)),
      polyline: null,
      optimizedOrder: ordered,
      provider: 'HAVERSINE',
    };
    await this.redis?.setJson(cacheKey, fallbackOut, 600).catch(() => undefined);
    return fallbackOut;
  }
}
