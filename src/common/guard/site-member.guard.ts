import { IRequest } from "@/common/interfaces/request.interface";
import { SiteAccessService } from "@/modules/site/site-access.service";
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

/**
 * Runs after JwtGuard on every route under /v1/sites/:siteId.
 * It loads the caller's membership of that site and puts the site, the member,
 * the member's permissions and area scope on the request.
 * A site you are not a member of answers 404 (not 403), so nobody can find out
 * which site ids exist.
 * A suspended site is closed for its members. Only GET /v1/sites/:siteId still
 * answers, so the app can say why.
 */
@Injectable()
export class SiteMemberGuard implements CanActivate {
  constructor(private readonly siteAccess: SiteAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req: IRequest = context.switchToHttp().getRequest();
    const siteId = req.params.siteId as string;
    const access = await this.siteAccess.resolve(siteId, req.user!.id);
    if (!access) throw new NotFoundException("Site not found");
    const readsTheSiteItself = req.method === "GET" && req.path.replace(/\/+$/, "").endsWith(`/sites/${siteId}`);
    if (access.site.status === "suspended" && !readsTheSiteItself)
      throw new ForbiddenException({ statusCode: 403, code: "site_suspended", message: "This site is suspended. Contact support." });
    req.site = access.site;
    req.member = access.member;
    req.permissions = access.permissions;
    req.areaIds = access.areaIds;
    return true;
  }
}
