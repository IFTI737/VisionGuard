import { PLAN_LIMIT_KEY } from "@/common/decorators/permissions.decorator";
import { IRequest } from "@/common/interfaces/request.interface";
import { EntitlementService } from "@/modules/billing/entitlement.service";
import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

/** Checks @CheckPlanLimit("cameras" | "members") before a row is created. */
@Injectable()
export class PlanLimitGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private readonly entitlement: EntitlementService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const resource = this.reflector.get<"cameras" | "members">(
      PLAN_LIMIT_KEY,
      context.getHandler(),
    );
    if (!resource) return true;
    const req: IRequest = context.switchToHttp().getRequest();
    await this.entitlement.assertLimit(req.site!.id, resource);
    return true;
  }
}
