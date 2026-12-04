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

import java.time.Instant;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.junit.jupiter.api.Test;

import io.uhndata.iap.auth.sessions.api.Session;
import io.uhndata.iap.auth.sessions.api.SessionCookies;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Tests for {@link LocalSessionLogoutHandler}.
 *
 * @version $Id$
 */
class LocalSessionLogoutHandlerTest
{
    private static final Instant NOW = Instant.parse("2026-12-03T09:00:00Z");

    private final SessionCookies sessions = mock(SessionCookies.class);

    private final LocalSessionLogoutHandler handler = new LocalSessionLogoutHandler(this.sessions);

    private final HttpServletRequest request = mock(HttpServletRequest.class);

    private final HttpServletResponse response = mock(HttpServletResponse.class);

    @Test
    void endsALocalAccountsSession()
    {
        final Session session = this.carrying(new Session("id", "alice", SessionCookies.FORM_KIND, NOW));
        when(this.request.isSecure()).thenReturn(true);
        when(this.sessions.end(session, true)).thenReturn("iap.session=");

        this.handler.dropCredentials(this.request, this.response);

        verify(this.response).addHeader("Set-Cookie", "iap.session=");
    }

    @Test
    void leavesASessionBegunThroughAnIdentityProviderToItsOwnLogout()
    {
        final Session session = this.carrying(new Session("id", "carol", "oidc:keycloak", NOW));

        this.handler.dropCredentials(this.request, this.response);

        verify(this.sessions, never()).end(session, false);
        verifyNoInteractions(this.response);
    }

    @Test
    void hasNothingToEndWithoutASession()
    {
        this.handler.dropCredentials(this.request, this.response);

        verifyNoInteractions(this.response);
    }

    @Test
    void takesNoPartInSigningIn()
    {
        assertNull(this.handler.extractCredentials(this.request, this.response));
        assertFalse(this.handler.requestCredentials(this.request, this.response));
    }

    private Session carrying(final Session session)
    {
        when(this.request.getCookies()).thenReturn(new Cookie[] { new Cookie("iap.session", "signed value") });
        when(this.sessions.read("signed value")).thenReturn(session);
        return session;
    }
}
