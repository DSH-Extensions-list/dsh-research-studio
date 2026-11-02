/** Additive native Research mode and shared workbench service. */
import path from 'node:path';
import z from '@deepseek-ai/schemastery';
import { createResearchService } from './src/service.js';
import { createDshAdapter } from './src/dsh-adapter.js';
import { registerRoutes } from './src/routes.js';
export const name='research-studio';
export const inject=['tools'];
export const Config=z.object({projectsDir:z.string().default('research/'),workerProvider:z.string().default('bharatcode'),workerModel:z.string().default('deepseek-v4.1-flash'),reviewerProvider:z.string().default('codex'),reviewerModel:z.string().default('gpt-6.1-sol')});
export async function apply(ctx,config={}) {
  const defaultCwd=ctx.get('workingDirectory')?.defaultDirectory??process.cwd();
  const root=path.resolve(defaultCwd,config.projectsDir??'research/');
  const adapter=createDshAdapter(ctx,{
    workerModel:{provider:config.workerProvider??'bharatcode',model:config.workerModel??'deepseek-v4.1-flash',reasoningEffort:'max'},
    reviewerModel:{provider:config.reviewerProvider??'codex',model:config.reviewerModel??'gpt-6.1-sol',reasoningEffort:'medium'},
  });
  const service=await createResearchService({root,dispatch:request=>adapter.dispatchStage(request)});
  ctx.provide('researchStudio',{version:1,service,adapter,root});
  ctx.effect(()=>async()=>{await service.dispose();await adapter.dispose();});
  ctx.inject(['webServer','connection'],scope=>{
    registerRoutes(scope,{connection:scope.connection,service,adapter,defaultCwd,
      capabilities:()=>({nativeChat:!!scope.get('sessionController'),conductorBridge:scope.get('conductorResearch')?.version===1,runner:process.platform==='linux'?'posix':'unavailable'})});
  });
}
