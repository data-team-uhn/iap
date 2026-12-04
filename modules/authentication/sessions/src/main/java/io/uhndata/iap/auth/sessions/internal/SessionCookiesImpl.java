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

import java.security.GeneralSecurityException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.metatype.annotations.Designate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.auth.keys.api.KeyStorage;
import io.uhndata.iap.auth.keys.api.KeyUnavailableException;
import io.uhndata.iap.auth.sessions.api.Session;
import io.uhndata.iap.auth.sessions.api.SessionCookies;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * Issues and checks session cookies with the configured limits. The cookie bounds the session's whole length, and
 * the session's record says when it ends without another request.
 *
 * <p>Without the signing key, which a deployment fault can withhold, no session can be checked or begun: every
 * cookie is refused, and beginning a session throws. Signing in then fails, rather than letting a session last
 * without a limit.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = SessionCookies.class)
@Designate(ocd = SessionLimitsConfiguration.class)
public class SessionCookiesImpl implements SessionCookies
{
    private static final Logger LOGGER = LoggerFactory.getLogger(SessionCookiesImpl.class);

    /** The name the session signing key has in the key store. */
    private static final String SIGNING_KEY_NAME = "session";

    /**
     * The longest renewal left unwritten. A renewal is written once it moves the session's end by this much, or by a
     * tenth of the idle limit when that is shorter.
     */
    private static final Duration LONGEST_RENEWAL_STEP = Duration.ofMinutes(1);

    private static final int RENEWAL_STEPS_PER_IDLE_LIMIT = 10;

    private final Clock clock;

    private final Duration idle;

    private final Duration maximum;

    private final Duration renewalStep;

    private final SignedSessions signer;

    private final SessionRecords records;

    /**
     * Loads the signing key and reads the limits.
     *
     * @param keys keeps the signing key, which every instance sharing the repository uses
     * @param records keeps track of when each session ends without another request
     * @param config the limits
     */
    @Activate
    public SessionCookiesImpl(@Reference final KeyStorage keys, @Reference final SessionRecords records,
        final SessionLimitsConfiguration config)
    {
        this(Clock.systemUTC(), config, loadSigner(keys), records);
    }

    /**
     * Uses the given clock and signer.
     *
     * @param clock tells the time
     * @param config the limits
     * @param signer signs and checks cookie values; {@code null} when the signing key could not be loaded
     * @param records keeps track of when each session ends without another request
     */
    SessionCookiesImpl(final Clock clock, final SessionLimitsConfiguration config, final SignedSessions signer,
        final SessionRecords records)
    {
        this.clock = clock;
        this.idle = Duration.ofMinutes(Math.max(1, config.idleMinutes()));
        this.maximum = Duration.ofMinutes(Math.max(1, config.maximumMinutes()));
        final Duration fraction = this.idle.dividedBy(RENEWAL_STEPS_PER_IDLE_LIMIT);
        this.renewalStep = fraction.compareTo(LONGEST_RENEWAL_STEP) < 0 ? fraction : LONGEST_RENEWAL_STEP;
        this.signer = signer;
        this.records = records;
    }

    @Override
    public String begin(final String userId, final String kind, final boolean secure)
    {
        if (this.signer == null) {
            throw new IllegalStateException("No session can be begun: the session signing key could not be loaded");
        }
        final Instant now = this.clock.instant();
        final Session session = new Session(UUID.randomUUID().toString(), userId, kind, now);
        this.records.create(session.id(), now.plus(this.idle));
        return header(this.signer.encode(session), this.maximum.getSeconds(), secure);
    }

    @Override
    public Session read(final String cookieValue)
    {
        if (cookieValue == null || this.signer == null) {
            return null;
        }
        final Session session = this.signer.decode(cookieValue);
        final Instant now = this.clock.instant();
        if (session == null || !now.isBefore(session.signedIn().plus(this.maximum))) {
            return null;
        }
        final Instant expires = this.records.expiry(session.id());
        return expires != null && now.isBefore(expires) ? session : null;
    }

    @Override
    public void renew(final Session session)
    {
        this.records.extend(session.id(), this.clock.instant().plus(this.idle), this.renewalStep);
    }

    @Override
    public String end(final Session session, final boolean secure)
    {
        if (session != null) {
            this.records.delete(session.id());
        }
        return header("", 0, secure);
    }

    private static String header(final String value, final long maxAgeSeconds, final boolean secure)
    {
        return COOKIE_NAME + "=" + value + "; Path=/; Max-Age=" + maxAgeSeconds + "; HttpOnly; SameSite=Lax"
            + (secure ? "; Secure" : "");
    }

    private static SignedSessions loadSigner(final KeyStorage keys)
    {
        try {
            return new SignedSessions(keys.getSecretKey(SIGNING_KEY_NAME, SignedSessions.SIGNATURE_ALGORITHM));
        } catch (final KeyUnavailableException | GeneralSecurityException e) {
            LOGGER.error("Sessions cannot be signed, so nobody can sign in: {}", e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(SessionCookiesImpl.class, "loadSigningKey"));
            return null;
        }
    }
}
