import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ExtensionTokenGuard } from './extension-token.guard';

function mockContext(token?: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers: token == null ? {} : { 'x-extension-token': token },
      }),
    }),
  } as ExecutionContext;
}

describe('ExtensionTokenGuard', () => {
  const guard = new ExtensionTokenGuard();
  const prev = { ...process.env };

  afterEach(() => {
    process.env.EXTENSION_TOKEN = prev.EXTENSION_TOKEN;
    process.env.ALLOW_INSECURE_NO_TOKEN = prev.ALLOW_INSECURE_NO_TOKEN;
    process.env.NODE_ENV = prev.NODE_ENV;
  });

  it('rejects when token configured but missing', () => {
    process.env.EXTENSION_TOKEN = 'secret';
    process.env.ALLOW_INSECURE_NO_TOKEN = '0';
    expect(() => guard.canActivate(mockContext())).toThrow(UnauthorizedException);
  });

  it('accepts matching token', () => {
    process.env.EXTENSION_TOKEN = 'secret';
    expect(guard.canActivate(mockContext('secret'))).toBe(true);
  });

  it('rejects mismatched token', () => {
    process.env.EXTENSION_TOKEN = 'secret';
    expect(() => guard.canActivate(mockContext('wrong'))).toThrow(UnauthorizedException);
  });

  it('allows insecure only when explicitly enabled and not production', () => {
    delete process.env.EXTENSION_TOKEN;
    process.env.ALLOW_INSECURE_NO_TOKEN = '1';
    process.env.NODE_ENV = 'development';
    expect(guard.canActivate(mockContext())).toBe(true);
  });

  it('rejects empty token in production even with insecure flag', () => {
    delete process.env.EXTENSION_TOKEN;
    process.env.ALLOW_INSECURE_NO_TOKEN = '1';
    process.env.NODE_ENV = 'production';
    expect(() => guard.canActivate(mockContext())).toThrow(UnauthorizedException);
  });
});
