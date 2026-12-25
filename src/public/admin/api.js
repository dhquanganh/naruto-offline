/** Gọi API của server. Lỗi mang sẵn câu giải thích tiếng Việt để hiện thẳng cho người dùng. */
export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api/v1/admin${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Không liên lạc được với server. Hãy kiểm tra cửa sổ server còn mở không.');
  }
  if (res.status === 401) {
    location.href = '/admin/login';
    throw new Error('Phiên đăng nhập đã hết hạn.');
  }
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error.message), { details: data.error.details ?? [] }); // details: ô nào sai
  return data;
}
