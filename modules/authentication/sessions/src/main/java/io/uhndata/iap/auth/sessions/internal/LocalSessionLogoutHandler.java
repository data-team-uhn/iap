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

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.sling.auth.core.spi.AuthenticationInfo;
import org.apache.sling.auth.core.spi.JakartaAuthenticationHandler;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.auth.sessions.api.Session;
import io.uhndata.iap.auth.sessions.api.SessionCookies;

/**
 * Ends a local account's session when its user signs out, so that no copy of the cookie can use it again.
 *
 * <p>Sling asks every authentication handler whose path covers a logout request to drop its credentials. This one
 * sits at {@code /} and takes no part in signing in: {@code extractCredentials} returns nothing and
 * {@code requestCredentials} declines. A session begun through an identity provider is left to that provider's own
 * logout, which needs to know how the user signed in.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = JakartaAuthenticationHandler.class,
    property = {
        JakartaAuthenticationHandler.PATH_PROPERTY + "=/",
        // Ranked below the sign-in handlers at /, so Sling asks them first
        "service.ranking:Integer=-10000"
    })
public class LocalSessionLogoutHandler implements JakartaAuthenticationHandler
{
    private static final String SET_COOKIE_HEADER = "Set-Cookie";

    private final SessionCookies sessions;

    private final RequestSessions requestSessions;

    /**
     * Binds the sessions service.
     *
     * @param sessions issues, checks and ends session cookies
     */
    @Activate
    public LocalSessionLogoutHandler(@Reference final SessionCookies sessions)
    {
        this.sessions = sessions;
        this.requestSessions = new RequestSessions(sessions);
    }

    @Override
    public AuthenticationInfo extractCredentials(final HttpServletRequest request, final HttpServletResponse response)
    {
        return null;
    }

    @Override
    public boolean requestCredentials(final HttpServletRequest request, final HttpServletResponse response)
    {
        return false;
    }

    @Override
    public void dropCredentials(final HttpServletRequest request, final HttpServletResponse response)
    {
        final Session session = this.requestSessions.of(request);
        if (session != null && SessionCookies.FORM_KIND.equals(session.kind())) {
            response.addHeader(SET_COOKIE_HEADER, this.sessions.end(session, request.isSecure()));
        }
    }
}
