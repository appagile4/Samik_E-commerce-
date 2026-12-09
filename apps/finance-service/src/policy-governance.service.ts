import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PolicyDocumentType, Prisma } from '@prisma/client';
import { RequestUserContext } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { CreatePolicyVersionDto } from './dto/finance.dto';

@Injectable()
export class PolicyGovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  async createPolicyDraft(admin: RequestUserContext, dto: CreatePolicyVersionDto) {
    return this.prisma.policyDocumentVersion.create({
      data: {
        policyType: dto.policyType as PolicyDocumentType,
        version: dto.version.trim(),
        title: dto.title.trim(),
        summary: dto.summary?.trim() || null,
        contentMarkdown: dto.contentMarkdown,
        targetRoles: dto.targetRoles ?? ['CUSTOMER', 'VENDOR', 'DELIVERY_PARTNER'],
        effectiveDate: new Date(dto.effectiveDate),
        status: 'DRAFT',
        createdBy: admin.userId,
      },
    });
  }

  async publishPolicyVersion(admin: RequestUserContext, policyId: string) {
    const draft = await this.prisma.policyDocumentVersion.findUnique({ where: { id: policyId } });
    if (!draft) throw new NotFoundException('Policy document version not found');

    const published = await this.prisma.runInTransaction(async (tx) => {
      await tx.policyDocumentVersion.updateMany({
        where: { policyType: draft.policyType, status: 'PUBLISHED' },
        data: { status: 'RETIRED' },
      });
      return tx.policyDocumentVersion.update({
        where: { id: policyId },
        data: { status: 'PUBLISHED', publishedBy: admin.userId, publishedAt: new Date() },
      });
    });

    await this.rabbitmq.publish(
      DomainEventName.POLICY_PUBLISHED,
      { policyId: published.id, policyType: published.policyType, version: published.version },
      { producer: 'finance-service' },
    );
    return published;
  }

  async listPublishedPolicies(policyType?: string) {
    const where: Prisma.PolicyDocumentVersionWhereInput = { status: 'PUBLISHED' };
    if (policyType) where.policyType = policyType as PolicyDocumentType;
    return this.prisma.policyDocumentVersion.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
    });
  }

  async listAllPoliciesAdmin() {
    return this.prisma.policyDocumentVersion.findMany({
      include: { _count: { select: { consents: true } } },
      orderBy: [{ policyType: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async acceptPolicyConsent(
    user: RequestUserContext,
    policyVersionId: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const policy = await this.prisma.policyDocumentVersion.findUnique({
      where: { id: policyVersionId },
    });
    if (!policy || policy.status !== 'PUBLISHED') {
      throw new BadRequestException('Only active published policy versions can be consented to');
    }

    return this.prisma.userPolicyConsent.upsert({
      where: { userId_policyVersionId: { userId: user.userId, policyVersionId } },
      create: {
        userId: user.userId,
        userRole: user.role,
        policyVersionId: policy.id,
        policyType: policy.policyType,
        version: policy.version,
        consentStatus: 'ACCEPTED',
        ipAddress: ipAddress ?? null,
        userAgent: userAgent?.slice(0, 250) ?? null,
      },
      update: { consentStatus: 'ACCEPTED', acceptedAt: new Date() },
    });
  }

  async getMyConsents(userId: string) {
    return this.prisma.userPolicyConsent.findMany({
      where: { userId },
      include: {
        policyVersion: { select: { title: true, effectiveDate: true, policyType: true } },
      },
      orderBy: { acceptedAt: 'desc' },
    });
  }

  async createMakerCheckerRequest(
    maker: RequestUserContext,
    body: {
      actionType: string;
      module: string;
      entityId: string;
      payload: Record<string, unknown>;
    },
  ) {
    return this.prisma.makerCheckerRequest.create({
      data: {
        actionType: body.actionType,
        module: body.module,
        entityId: body.entityId,
        payloadJson: body.payload as Prisma.InputJsonValue,
        makerId: maker.userId,
        makerRole: maker.role,
        status: 'PENDING',
      },
    });
  }

  async reviewMakerCheckerRequest(
    checker: RequestUserContext,
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reason?: string,
  ) {
    const req = await this.prisma.makerCheckerRequest.findUnique({ where: { id: requestId } });
    if (!req) throw new NotFoundException('Maker-checker request not found');
    if (req.status !== 'PENDING') throw new ConflictException('Request already reviewed');
    if (req.makerId === checker.userId) {
      throw new ForbiddenException(
        'Four-eyes principle: checker cannot approve or reject their own request',
      );
    }
    return this.prisma.makerCheckerRequest.update({
      where: { id: requestId },
      data: {
        status: decision,
        checkerId: checker.userId,
        checkerRole: checker.role,
        reason: reason ?? null,
        reviewedAt: new Date(),
      },
    });
  }

  async listMakerCheckerRequests() {
    return this.prisma.makerCheckerRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 60 });
  }
}
