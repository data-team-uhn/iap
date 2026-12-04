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

import java.time.Duration;
import java.time.Instant;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * Keeps track of when each session ends unless another request renews it. A session has one record, at
 * {@code /jcr:system/iap-sessions/<session id>}, which every instance sharing the repository reads. A session without
 * a record has ended, and so has one whose record cannot be read.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = SessionRecords.class)
public class SessionRecords
{
    /** Where the records live. */
    static final String RECORDS_ROOT = "/jcr:system/iap-sessions";

    /** The property holding when a session ends unless renewed. */
    static final String EXPIRES_PROPERTY = "expires";

    private static final Logger LOGGER = LoggerFactory.getLogger(SessionRecords.class);

    private static final String PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    private static final String UNSTRUCTURED_TYPE = "nt:unstructured";

    private static final TimeZone STORED_ZONE = TimeZone.getTimeZone("UTC");

    private final ResourceResolverFactory resolverFactory;

    /**
     * Binds the factory that logs in the service user keeping the records.
     *
     * @param resolverFactory supplies the service user that reads and writes the records
     */
    @Activate
    public SessionRecords(@Reference final ResourceResolverFactory resolverFactory)
    {
        this.resolverFactory = resolverFactory;
    }

    /**
     * Records a new session.
     *
     * @param id the session
     * @param expires when it ends unless renewed
     * @throws IllegalStateException if the record cannot be stored, so the session cannot begin
     */
    void create(final String id, final Instant expires)
    {
        try (ResourceResolver resolver = this.login()) {
            final Resource root = resolver.getResource(RECORDS_ROOT);
            if (root == null) {
                throw new PersistenceException(RECORDS_ROOT + " cannot be read: repoinit did not create it, or the"
                    + " service user may not read it");
            }
            resolver.create(root, id, Map.of(PRIMARY_TYPE_PROPERTY, UNSTRUCTURED_TYPE,
                EXPIRES_PROPERTY, calendar(expires)));
            resolver.commit();
        } catch (final LoginException | PersistenceException e) {
            LOGGER.error("A session could not be recorded, so nobody can sign in: {}", e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(SessionRecords.class, "create"));
            throw new IllegalStateException("The session could not be recorded", e);
        }
    }

    /**
     * When a session ends unless renewed.
     *
     * @param id the session
     * @return the time it ends; {@code null} if it has no record, or the record cannot be read
     */
    Instant expiry(final String id)
    {
        try (ResourceResolver resolver = this.login()) {
            final Resource record = resolver.getResource(path(id));
            return record == null ? null : expiryOf(record);
        } catch (final LoginException e) {
            LOGGER.error("Session records cannot be read, so every session has ended: {}", e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(SessionRecords.class, "expiry"));
            return null;
        }
    }

    /**
     * Moves the end of a session later. A move shorter than the given step is not written, so a busy session writes
     * its record once a step at most.
     *
     * @param id the session
     * @param expires when it now ends unless renewed again
     * @param step the shortest move worth writing
     */
    void extend(final String id, final Instant expires, final Duration step)
    {
        try (ResourceResolver resolver = this.login()) {
            final Resource record = resolver.getResource(path(id));
            final ModifiableValueMap properties = record == null ? null : record.adaptTo(ModifiableValueMap.class);
            final Calendar current = properties == null ? null : properties.get(EXPIRES_PROPERTY, Calendar.class);
            if (current == null || expires.isBefore(current.toInstant().plus(step))) {
                return;
            }
            properties.put(EXPIRES_PROPERTY, calendar(expires));
            resolver.commit();
        } catch (final PersistenceException e) {
            // A request running alongside renewed the session or ended it, so this renewal is not needed
            LOGGER.debug("A session renewal lost to another change of the same record: {}", e.getMessage());
        } catch (final LoginException e) {
            LOGGER.error("A session could not be renewed: {}", e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(SessionRecords.class, "extend"));
        }
    }

    /**
     * Removes a session's record, which ends the session.
     *
     * @param id the session
     */
    void delete(final String id)
    {
        try (ResourceResolver resolver = this.login()) {
            final Resource record = resolver.getResource(path(id));
            if (record != null) {
                resolver.delete(record);
                resolver.commit();
            }
        } catch (final LoginException | PersistenceException e) {
            LOGGER.warn("A session could not be ended when its user signed out; it ends at its idle limit instead:"
                + " {}", e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(SessionRecords.class, "delete"));
        }
    }

    /**
     * Removes the records of the sessions that have ended without signing out.
     *
     * @param now the time to compare their ends with
     */
    void deleteExpired(final Instant now)
    {
        try (ResourceResolver resolver = this.login()) {
            final Resource root = resolver.getResource(RECORDS_ROOT);
            if (root == null) {
                // Beginning a session already reports the missing root
                return;
            }
            final List<Resource> expired = StreamSupport.stream(root.getChildren().spliterator(), false)
                .filter(record -> !isLive(record, now))
                .collect(Collectors.toList());
            for (final Resource record : expired) {
                resolver.delete(record);
            }
            resolver.commit();
            LOGGER.debug("Removed the records of {} ended sessions", expired.size());
        } catch (final LoginException | PersistenceException e) {
            LOGGER.warn("The records of ended sessions could not be removed: {}", e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(SessionRecords.class, "deleteExpired"));
        }
    }

    private ResourceResolver login() throws LoginException
    {
        return this.resolverFactory.getServiceResourceResolver(null);
    }

    private static boolean isLive(final Resource record, final Instant now)
    {
        final Instant expires = expiryOf(record);
        return expires != null && now.isBefore(expires);
    }

    private static Instant expiryOf(final Resource record)
    {
        final Calendar expires = record.getValueMap().get(EXPIRES_PROPERTY, Calendar.class);
        return expires == null ? null : expires.toInstant();
    }

    private static Calendar calendar(final Instant instant)
    {
        final Calendar calendar = new GregorianCalendar(STORED_ZONE);
        calendar.setTimeInMillis(instant.toEpochMilli());
        return calendar;
    }

    private static String path(final String id)
    {
        return RECORDS_ROOT + "/" + id;
    }
}
