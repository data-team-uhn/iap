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

import { expect, type APIRequestContext } from '@playwright/test';

import { adminAuth } from './auth';
import { childrenOfType, type SerializedChild } from './nodes';

type SerializedNode = Record<string, unknown>;

/** A node with its references as raw identifiers, so that two nodes' references can be compared. */
export async function read(request: APIRequestContext, path: string): Promise<SerializedNode> {
  const response = await request.get(`${path}.-dereference.json`, { headers: adminAuth });
  expect(response.status(), `${path} should be readable`).toBe(200);
  return await response.json() as SerializedNode;
}

/** Sends an administrator's event, and returns the answer. */
export async function send(request: APIRequestContext, path: string, event: string, form: Record<string, string> = {}) {
  const response = await request.post(`${path}.${event}.json`, { headers: adminAuth, form, maxRedirects: 0 });
  expect(response.ok(), `${event} on ${path}: ${await response.text()}`).toBeTruthy();
  return await response.json() as { path?: string };
}

/** Creates a schema from a version of another, and returns its path and its one version, a draft, as listed. */
export async function copyIntoNewSchema(
  request: APIRequestContext, source: string, title: string, version: string,
): Promise<{ schema: string; copy: SerializedChild & { '@path': string } }> {
  const created = await request.post('/Schemas.create.json', {
    headers: adminAuth,
    form: { title, version, source },
    maxRedirects: 0,
  });
  expect(created.status(), await created.text()).toBe(201);
  const schema = (await created.json() as { path: string }).path;

  // A draft is listed only to a reader asking for -active
  const listing = await request.get(`${schema}.1.simple.-active.json`, { headers: adminAuth });
  expect(listing.status()).toBe(200);
  const versions = childrenOfType(await listing.json(), 'sch:SchemaVersion');
  expect(versions).toHaveLength(1);
  const path = versions[0]['@path'] ?? '';
  expect(path, 'the copy is listed with its path').not.toBe('');
  return { schema, copy: { ...versions[0], '@path': path } };
}

/**
 * Links some content to other content, writing what the links service would. It writes one link only, into any version,
 * where the `startFrom` event links a part into every published version of a schema.
 */
export async function link(
  request: APIRequestContext, from: string, type: string, to: string, label = `A ${type} link`,
): Promise<void> {
  const [ definition, target ] = await Promise.all([ read(request, `/LinkTypes/${type}`), read(request, to) ]);
  const weak = definition.weak === true;
  const written = await request.post(`${from}/link:links`, {
    headers: adminAuth,
    form: {
      'jcr:primaryType': 'link:Links',
      [`${type}/jcr:primaryType`]: weak ? 'link:WeakLink' : 'link:Link',
      [`${type}/type`]: String(definition['jcr:uuid']),
      [`${type}/type@TypeHint`]: 'Reference',
      [`${type}/reference`]: String(target['jcr:uuid']),
      [`${type}/reference@TypeHint`]: weak ? 'WeakReference' : 'Reference',
      [`${type}/label`]: label,
    },
  });
  expect(written.ok(), await written.text()).toBeTruthy();
}

/** A link as the content holding it lists it. */
export interface ListedLink {
  type: string;
  label?: string;
  reference?: string;
}

/** The links some content holds, in the order of their types; empty if it holds none. */
export async function linksOf(request: APIRequestContext, path: string): Promise<ListedLink[]> {
  const response = await request.get(`${path}.1.json`, { headers: adminAuth });
  expect(response.status(), `${path} should be readable`).toBe(200);
  const links = (await response.json() as { 'link:links'?: ListedLink[] })['link:links'] ?? [];
  return links.sort((one, other) => one.type.localeCompare(other.type));
}
