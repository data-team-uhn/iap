/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { createHash } from 'node:crypto';

import { expect, type APIRequestContext } from '@playwright/test';

import { adminAuth } from './auth';
import { childrenOfType } from './nodes';

/** What an active version says about the last parse of its diagram. */
interface ParsedVersion {
  tags?: string[];
  bpmnAuthoritative?: boolean;
  bpmnXmlParsedHash?: string;
  parseProblems?: string[];
}

/** A service task in a diagram that has a body, and so may name its step, such as `<iap:delete/>`. */
const SERVICE_TASK_PATTERN = /<bpmn:serviceTask\b([^>]*[^/])>([\s\S]*?)<\/bpmn:serviceTask>/g;

const ID_PATTERN = /\bid="([^"]+)"/;

const EXTENSION_PATTERN = /<bpmn:extensionElements>\s*<iap:(\w+)/;

/** How long `BpmnXmlReconciler` may take to parse the diagrams it found before the editor registered. */
const RECONCILER_TIMEOUT_MILLIS = 30_000;

/**
 * Checks that each active system workflow got its flow nodes from the diagram it holds now, with no parse problem.
 * The editor parses a diagram when it loads, and `BpmnXmlReconciler` parses those loaded before the editor or before
 * the vocabulary they use, a few seconds later. A failure lists every version that is wrong, and what is wrong with
 * it.
 *
 * @param request a request context for the instance under test
 */
export async function expectSystemWorkflowsParsed(request: APIRequestContext): Promise<void> {
  await expect(async () => {
    const response = await request.get('/SystemWorkflows.2.json', { headers: adminAuth });
    expect(response.ok(), '/SystemWorkflows could not be listed').toBeTruthy();
    const listing = await response.json() as Record<string, unknown>;

    const wrong: string[] = [];
    let checked = 0;
    for (const [ definition, value ] of Object.entries(listing)) {
      for (const [ name, version ] of Object.entries(value as Record<string, unknown>)) {
        if (!childrenOfType({ version }, 'wf:WorkflowVersion').length) {
          continue;
        }
        const parsed = version as ParsedVersion;
        if (!parsed.tags?.includes('active') || parsed.bpmnAuthoritative === false) {
          continue;
        }
        checked += 1;
        wrong.push(...await problemsOf(request, `/SystemWorkflows/${definition}/${name}`, parsed));
      }
    }

    // None checked means the initial content never landed, not that every workflow is fine
    expect(checked, 'no active system workflow was found').toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  }).toPass({ timeout: RECONCILER_TIMEOUT_MILLIS });
}

async function problemsOf(request: APIRequestContext, path: string, version: ParsedVersion): Promise<string[]> {
  const diagram = await request.get(`${path}/bpmn.xml`, { headers: adminAuth });
  if (!diagram.ok()) {
    return [ `${path} has no diagram to parse` ];
  }
  const problems: string[] = [];
  const bytes = await diagram.body();
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (version.bpmnXmlParsedHash !== hash) {
    problems.push(`${path} was not parsed from its current diagram`);
  }
  for (const problem of version.parseProblems ?? []) {
    problems.push(`${path}: ${problem}`);
  }
  if (version.tags?.includes('invalid') !== (version.parseProblems !== undefined)) {
    problems.push(`${path} is tagged ${version.tags?.join(', ')}, which does not match its parse problems`);
  }
  problems.push(...await handlerlessTasksOf(request, path, bytes.toString('utf8')));
  return problems;
}

/**
 * The service tasks that name a step in the diagram but run none. A task parsed before the vocabulary entry for its
 * step loaded matches the generic service task, which has no handler, and reports no problem.
 */
async function handlerlessTasksOf(request: APIRequestContext, path: string, diagram: string): Promise<string[]> {
  const named = [ ...diagram.matchAll(SERVICE_TASK_PATTERN) ]
    .map(([ , attributes, body ]) => ({
      id: ID_PATTERN.exec(attributes)?.[1],
      step: EXTENSION_PATTERN.exec(body)?.[1],
    }))
    .filter((task): task is { id: string, step: string } => Boolean(task.id && task.step));
  if (!named.length) {
    return [];
  }
  const response = await request.get(`${path}.1.json`, { headers: adminAuth });
  expect(response.ok(), `${path} could not be read`).toBeTruthy();
  const nodes = await response.json() as Record<string, { handler?: string } | undefined>;
  return named.filter(({ id }) => !nodes[id]?.handler)
    .map(({ id, step }) => `${path}: service task ${id} names <iap:${step}> but runs no handler`);
}
