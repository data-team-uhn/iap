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
package io.uhndata.iap.auth.sessions.api;

import java.time.Instant;

import org.jetbrains.annotations.NotNull;

/**
 * A browser's session: which one it is, who signed in, how, and when. How long it may go unused is kept by the
 * server, never in the browser.
 *
 * @param id identifies the session among every session the server keeps
 * @param userId the signed-in user
 * @param kind how the user signed in, such as {@link SessionCookies#FORM_KIND}, or {@code oidc:} and an identity
 *     provider's name
 * @param signedIn when the user signed in, which bounds how long renewals can keep the session going
 * @version $Id$
 * @since 0.1.0
 */
public record Session(@NotNull String id, @NotNull String userId, @NotNull String kind, @NotNull Instant signedIn)
{
}
