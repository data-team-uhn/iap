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

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.auth.keys.api.KeyStorage;
import io.uhndata.iap.auth.keys.api.KeyUnavailableException;
import io.uhndata.iap.auth.sessions.api.Session;
import io.uhndata.iap.auth.sessions.api.SessionCookies;
import io.uhndata.iap.utils.testing.TestResolverFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Tests for {@link SessionCookiesImpl}.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class SessionCookiesImplTest
{
    private static final Instant SIGN_IN = Instant.parse("2026-11-26T09:00:00Z");

    private static final SecretKey KEY = new SecretKeySpec("the key".getBytes(StandardCharsets.UTF_8), "HmacSHA256");

    private final SlingContext context = new SlingContext(ResourceResolverType.RESOURCERESOLVER_MOCK);

    private final MovingClock clock = new MovingClock(SIGN_IN);

    private SessionRecords records;

    private SessionCookiesImpl sessions;

    @BeforeEach
    void setUp()
    {
        this.context.create().resource(SessionRecords.RECORDS_ROOT);
        this.records = new SessionRecords(TestResolverFactory.serving(this.context.resourceResolver()));
        this.sessions = this.withLimits(30, 480);
    }

    @Test
    void beginsASessionWhoseCookieLastsTheMaximum()
    {
        final String header = this.sessions.begin("alice", SessionCookies.FORM_KIND, false);

        assertTrue(header.startsWith("iap.session="));
        assertTrue(header.endsWith("; Path=/; Max-Age=28800; HttpOnly; SameSite=Lax"));
        final Session session = this.sessions.read(valueOf(header));
        assertEquals("alice", session.userId());
        assertEquals(SessionCookies.FORM_KIND, session.kind());
        assertEquals(SIGN_IN, session.signedIn());
        assertEquals(SIGN_IN.plus(Duration.ofMinutes(30)), this.records.expiry(session.id()));
    }

    @Test
    void givesEachSessionItsOwnId()
    {
        assertNotEquals(this.begin().id(), this.begin().id());
    }

    @Test
    void sendsTheCookieOverHttpsOnlyWhenTheRequestCameThatWay()
    {
        assertTrue(this.sessions.begin("alice", SessionCookies.FORM_KIND, true).endsWith("; Secure"));
        assertTrue(this.sessions.end(null, true).endsWith("; Secure"));
    }

    @Test
    void endsASessionLeftIdle()
    {
        final String value = valueOf(this.sessions.begin("alice", SessionCookies.FORM_KIND, false));

        this.clock.advance(Duration.ofMinutes(29));
        assertNotNull(this.sessions.read(value));
        this.clock.advance(Duration.ofMinutes(1));
        assertNull(this.sessions.read(value));
    }

    @Test
    void renewingGivesTheSameCookieAnotherFullIdleStretch()
    {
        final String value = valueOf(this.sessions.begin("alice", SessionCookies.FORM_KIND, false));
        this.clock.advance(Duration.ofMinutes(20));

        this.sessions.renew(this.sessions.read(value));

        this.clock.advance(Duration.ofMinutes(29));
        assertNotNull(this.sessions.read(value));
        this.clock.advance(Duration.ofMinutes(1));
        assertNull(this.sessions.read(value));
    }

    @Test
    void writesARenewalOnceItMovesTheEndAMinute()
    {
        final Session session = this.begin();

        this.clock.advance(Duration.ofSeconds(59));
        this.sessions.renew(session);
        assertEquals(SIGN_IN.plus(Duration.ofMinutes(30)), this.records.expiry(session.id()));

        this.clock.advance(Duration.ofSeconds(1));
        this.sessions.renew(session);
        assertEquals(SIGN_IN.plus(Duration.ofMinutes(31)), this.records.expiry(session.id()));
    }

    @Test
    void writesRenewalsOfAShortIdleLimitMoreOften()
    {
        final SessionCookiesImpl brief = this.withLimits(5, 480);
        final Session session = brief.read(valueOf(brief.begin("alice", SessionCookies.FORM_KIND, false)));

        this.clock.advance(Duration.ofSeconds(30));
        brief.renew(session);

        assertEquals(SIGN_IN.plus(Duration.ofSeconds(330)), this.records.expiry(session.id()));
    }

    @Test
    void noRenewalCarriesASessionPastTheMaximum()
    {
        final String value = valueOf(this.sessions.begin("alice", SessionCookies.FORM_KIND, false));
        for (int i = 0; i < 31; i++) {
            this.clock.advance(Duration.ofMinutes(15));
            this.sessions.renew(this.sessions.read(value));
        }

        // Seven hours and three quarters in, renewed until a quarter past the eighth hour
        this.clock.advance(Duration.ofMinutes(15));
        assertNull(this.sessions.read(value));
    }

    @Test
    void refusesWhatIsNotASession()
    {
        assertNull(this.sessions.read(null));
        assertNull(this.sessions.read("forged"));
    }

    @Test
    void refusesASessionAShorterMaximumHasEnded()
    {
        final String value = valueOf(this.sessions.begin("alice", SessionCookies.FORM_KIND, false));
        this.clock.advance(Duration.ofMinutes(20));
        this.sessions.renew(this.sessions.read(value));
        this.clock.advance(Duration.ofMinutes(25));
        // Renewed at 09:45, until 10:15
        this.sessions.renew(this.sessions.read(value));
        final SessionCookiesImpl stricter = this.withLimits(30, 60);
        assertNotNull(stricter.read(value));

        this.clock.advance(Duration.ofMinutes(15));

        // Idle until 10:15 still, but a one-hour maximum ended at 10:00
        assertNotNull(this.sessions.read(value));
        assertNull(stricter.read(value));
    }

    @Test
    void endingRemovesTheCookieAndEndsTheSessionForEveryCopyOfIt()
    {
        final String value = valueOf(this.sessions.begin("alice", SessionCookies.FORM_KIND, false));

        assertEquals("iap.session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
            this.sessions.end(this.sessions.read(value), false));

        assertNull(this.sessions.read(value));
    }

    @Test
    void endingNoSessionOnlyRemovesTheCookie()
    {
        assertEquals("iap.session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax", this.sessions.end(null, false));
    }

    @Test
    void sharesTheKeyWithEveryInstanceUsingTheRepository() throws KeyUnavailableException
    {
        final SessionCookiesImpl first = new SessionCookiesImpl(keysGiving(KEY), this.records, limits(30, 480));
        final SessionCookiesImpl second = new SessionCookiesImpl(keysGiving(KEY), this.records, limits(30, 480));

        final String value = valueOf(first.begin("alice", SessionCookies.FORM_KIND, false));

        assertEquals("alice", second.read(value).userId());
    }

    @Test
    void refusesEverySessionWithoutAKey() throws KeyUnavailableException
    {
        final KeyStorage keys = mock(KeyStorage.class);
        when(keys.getSecretKey("session", "HmacSHA256")).thenThrow(new KeyUnavailableException("no key store"));
        final SessionCookiesImpl keyless = new SessionCookiesImpl(keys, this.records, limits(30, 480));

        assertNull(keyless.read(valueOf(this.sessions.begin("alice", SessionCookies.FORM_KIND, false))));
        assertThrows(IllegalStateException.class, () -> keyless.begin("alice", SessionCookies.FORM_KIND, false));
    }

    private Session begin()
    {
        return this.sessions.read(valueOf(this.sessions.begin("alice", SessionCookies.FORM_KIND, false)));
    }

    private SessionCookiesImpl withLimits(final int idleMinutes, final int maximumMinutes)
    {
        return new SessionCookiesImpl(this.clock, limits(idleMinutes, maximumMinutes), signer(), this.records);
    }

    private static SignedSessions signer()
    {
        try {
            return new SignedSessions(KEY);
        } catch (final GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static SessionLimitsConfiguration limits(final int idleMinutes, final int maximumMinutes)
    {
        final SessionLimitsConfiguration config = mock(SessionLimitsConfiguration.class);
        when(config.idleMinutes()).thenReturn(idleMinutes);
        when(config.maximumMinutes()).thenReturn(maximumMinutes);
        return config;
    }

    // A key store giving every instance the same session key
    private static KeyStorage keysGiving(final SecretKey key) throws KeyUnavailableException
    {
        final KeyStorage keys = mock(KeyStorage.class);
        when(keys.getSecretKey("session", "HmacSHA256")).thenReturn(key);
        return keys;
    }

    private static String valueOf(final String header)
    {
        return header.substring(header.indexOf('=') + 1, header.indexOf(';'));
    }

    /** A clock that stands still until a test moves it on. */
    private static final class MovingClock extends Clock
    {
        private Instant now;

        MovingClock(final Instant start)
        {
            this.now = start;
        }

        void advance(final Duration duration)
        {
            this.now = this.now.plus(duration);
        }

        @Override
        public ZoneId getZone()
        {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(final ZoneId zone)
        {
            return this;
        }

        @Override
        public Instant instant()
        {
            return this.now;
        }
    }
}
