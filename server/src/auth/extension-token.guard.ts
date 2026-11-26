import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

@Injectable()
export class ExtensionTokenGuard implements CanActivate {
  private readonly logger = new Logger(ExtensionTokenGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const expected = String(process.env.EXTENSION_TOKEN || '').trim();
    const allowInsecure = process.env.ALLOW_INSECURE_NO_TOKEN === '1';
    const isProd = process.env.NODE_ENV === 'production';

    if (!expected) {
      if (isProd || !allowInsecure) {
        throw new UnauthorizedException(
          '服务器未配置 EXTENSION_TOKEN。请在 server/.env 设置后重启；本地调试可设 ALLOW_INSECURE_NO_TOKEN=1',
        );
      }
      this.logger.warn('EXTENSION_TOKEN 未配置，已按 ALLOW_INSECURE_NO_TOKEN=1 放行');
      return true;
    }

    const req = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const token = String(req.headers['x-extension-token'] || '').trim();
    if (token !== expected) {
      throw new UnauthorizedException('扩展 Token 无效');
    }
    return true;
  }
}
