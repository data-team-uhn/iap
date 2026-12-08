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
package io.uhndata.iap.auth.sessions.internal;

import java.util.Arrays;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;

import io.uhndata.iap.auth.sessions.api.Session;
import io.uhndata.iap.auth.sessions.api.SessionCookies;

/**
 * Finds the session a request's cookie holds.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class RequestSessions
{
    private final SessionCookies sessions;

    /**
     * Checks cookies with the sessions service.
     *
     * @param sessions issues and checks session cookies
     */
    RequestSessions(final SessionCookies sessions)
    {
        this.sessions = sessions;
    }

    /**
     * The live session a request carries.
     *
     * @param request the request
     * @return its session; {@code null} if it carries none, or one that has ended
     */
    Session of(final HttpServletRequest request)
    {
        final Cookie[] cookies = request.getCookies();
        return cookies == null ? null : this.sessions.read(Arrays.stream(cookies)
            .filter(cookie -> SessionCookies.COOKIE_NAME.equals(cookie.getName()))
            .map(Cookie::getValue)
            .findFirst()
            .orElse(null));
    }
}
