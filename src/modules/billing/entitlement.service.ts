import { Plan } from "@/modules/billing/entities/plan.entity";
import { SubscriptionItem } from "@/modules/billing/entities/subscription-item.entity";
import { Subscription } from "@/modules/billing/entities/subscription.entity";
import { Camera } from "@/modules/camera/entities/camera.entity";
import { SiteMember } from "@/modules/site/entities/site-member.entity";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, In, IsNull, Not, Repository } from "typeorm";

/**
 * "What is this site allowed to have?"  One place answers it for the whole
 * backend: PlanLimitGuard, the rule service (is this pack bought?) and the
 * billing screens all ask here.
 */
@Injectable()
export class EntitlementService {
  constructor(
    @InjectRepository(Plan) private readonly planRepository: Repository<Plan>,
  ) {}

  /** Give the manager when a transaction is open, so everything runs on its own connection. */
  async forSite(siteId: string, manager: EntityManager = this.planRepository.manager) {
    const subscription = await manager.findOne(Subscription, { where: { siteId } });
    const plan = subscription ? await manager.findOne(Plan, { where: { id: subscription.planId } }) : null;
    const items = subscription ? await manager.find(SubscriptionItem, { where: { subscriptionId: subscription.id, endedAt: IsNull() } }) : [];
    return { subscription, plan, items, packIds: items.map((i) => i.packId) };
  }

  async usage(siteId: string, manager: EntityManager = this.planRepository.manager) {
    const cameras = await manager.count(Camera, { where: { siteId } }); // soft-deleted cameras are not counted
    const members = await manager.count(SiteMember, { where: { siteId, status: In(["active", "invited"]), role: Not("contact") } });
    return { cameras, members };
  }

  async checkLimit(siteId: string, resource: "cameras" | "members", manager: EntityManager = this.planRepository.manager) {
    const { plan } = await this.forSite(siteId, manager);
    const used = (await this.usage(siteId, manager))[resource];
    const limit = resource === "cameras" ? (plan?.maxCameras ?? 0) : (plan?.maxMembers ?? null);
    return { allowed: limit === null || used < limit, used, limit, plan: plan?.name ?? "none" };
  }

  async assertLimit(siteId: string, resource: "cameras" | "members", manager?: EntityManager) {
    const check = await this.checkLimit(siteId, resource, manager);
    if (check.allowed) return;
    throw new ForbiddenException({
      statusCode: 403,
      code: "plan_limit",
      message: `Your plan (${check.plan}) allows ${check.limit} ${resource}. You already have ${check.used}.`,
    });
  }

  /**
   * The guard alone is not enough: requests that arrive together all pass it before the first row is saved.
   * Call this first inside the transaction that saves the row. Postgres lets one of them in at a time,
   * and the next one counts again after the first one is committed.
   */
  async lockAndAssertLimit(manager: EntityManager, siteId: string, resource: "cameras" | "members") {
    await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`plan-limit:${siteId}`]);
    await this.assertLimit(siteId, resource, manager);
  }
}
