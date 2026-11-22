import {randomUUID} from 'node:crypto';

export class AppError extends Error {
  constructor(code, message, {status=400, retryable=false, stage='validation', httpStatus=null}={}) {
    super(message);
    Object.assign(this, {code, status, retryable, stage, httpStatus});
  }
}

export function safeError(error) {
  const e = error instanceof AppError ? error : new AppError('LOCAL_ERROR', 'The operation could not be completed. Saved research is retained.', {status:500, stage:'local'});
  return {error:e.message, code:e.code, eventId:e.eventId ?? null};
}

export function eventFor(error, operation, elapsedMs=0) {
  return {id:randomUUID(), utc:new Date().toISOString(), operation, code:error instanceof AppError?error.code:'LOCAL_ERROR',
    stage:error instanceof AppError?error.stage:'local', httpStatus:error.httpStatus ?? null, elapsedMs,
    ...(transportCodes.has(error.transportCode)?{transportCode:error.transportCode}:{})};
}

const transportCodes=new Set(['EACCES','EPERM','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT']);
export function transportError(error){
  const cause=error?.cause;
  const codes=[cause?.code,error?.code,...(Array.isArray(cause?.errors)?cause.errors.map(e=>e?.code):[])];
  const transportCode=codes.find(c=>transportCodes.has(c));
  const denied=codes.some(c=>c==='EACCES'||c==='EPERM'),timeout=error?.name==='TimeoutError'||['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(transportCode);
  const e=new AppError(denied?'NETWORK_ACCESS_DENIED':timeout?'PROVIDER_TIMEOUT':'NETWORK_ERROR',
    denied?'Windows denied network access for the running 50TOC service. Restart 50TOC with network access enabled, then test the connection again.':timeout?'Scavio did not respond before the connection timed out. Saved research is retained.':'Scavio could not be reached. Check the internet connection and test again. Saved research is retained.',
    {status:502,retryable:!denied,stage:'transport'});
  if(transportCode)e.transportCode=transportCode;
  return e;
}

export function nonnegativeNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string') return null;
  const s = value.trim().replace(/^\$/, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)) return null;
  const n = Number(s.replaceAll(',', ''));
  return Number.isFinite(n) ? n : null;
}

export function redact(value, secrets=[]) {
  return JSON.parse(JSON.stringify(value, (name, v) => {
    if (/^(?:authorization|api[_-]?key|.*token|password|secret|cookie|set-cookie|headers|credentials)$/i.test(name)) return '[REDACTED]';
    if (typeof v !== 'string') return v;
    let s = v;
    for (const secret of secrets.filter(Boolean)) s = s.split(secret).join('[REDACTED]');
    s = s.replace(/Bearer\s+[^\s"<>]+/gi, 'Bearer [REDACTED]');
    if (/^https?:\/\//i.test(s)) {
      try {
        const u = new URL(s); u.username=''; u.password='';
        for (const k of [...u.searchParams.keys()]) if (/token|key|auth|secret|signature|credential/i.test(k)) u.searchParams.set(k,'[REDACTED]');
        s=u.href;
      } catch { return '[Invalid URL]'; }
    }
    return s;
  }));
}
