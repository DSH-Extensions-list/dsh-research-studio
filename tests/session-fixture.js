import { Context } from '@deepseek-ai/cordis'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { buildSessionHeader, checkSessionLog } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'
const dataService = new MemorySessionDataService(new Context())
export function testSession(id, events = []) {
  const log = checkSessionLog(id, buildSessionHeader(id), [...events], undefined, 'snapshot')
  return Session.fromData(new ArraySessionData(log, dataService), { mode: 'create' })
}
