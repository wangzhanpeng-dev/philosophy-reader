export function serviceURL(value) {
  let u;
  try {
    u = new URL(value);
  } catch {
    throw Error('请填写完整的服务地址。');
  }
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    )
  )
    throw Error('请用不含凭据和查询参数的 HTTPS 地址。本机开发可用 localhost。');
  return u.href;
}
export async function post(url, data, token, signal) {
  const res = await fetch(serviceURL(url), {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(data),
  });
  if (!res.ok)
    throw Error(
      {
        401: '登录信息或密钥有误，请重新输入。',
        403: '访问被拒绝，请检查服务权限。',
        409: '出现冲突。账号可能已注册，或另一台设备刚完成同步。请重试。',
        413: '数据超过服务允许的大小。',
        429: '请求次数过多，请稍后重试。',
      }[res.status] || '服务返回错误 ' + res.status,
    );
  return res.json();
}
