// 시험용 서버가 쓸 빈 포트 찾기. 제작기는 포트와 그 다음 포트(미리보기)를 함께 쓰므로 둘 다 비어 있는지 본다.
// (무작위로만 고르면 같은 때 도는 다른 시험의 서버와 겹쳐, 남의 서버에 말을 걸다 실패할 수 있다)
import net from 'node:net';

const isFree = (port) => new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', () => resolve(false));
  s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
});

// from ~ from+span 사이에서 port, port+1 이 모두 빈 곳을 준다
export async function freePortPair(from = 8200, span = 1500) {
  for (let i = 0; i < 60; i++) {
    const port = from + Math.floor(Math.random() * (span / 2)) * 2;
    if (await isFree(port) && await isFree(port + 1)) return port;
  }
  throw new Error('시험용 서버가 쓸 빈 포트를 찾지 못했습니다');
}
