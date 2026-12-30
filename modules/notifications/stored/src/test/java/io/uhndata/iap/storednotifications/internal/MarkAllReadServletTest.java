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
package io.uhndata.iap.storednotifications.internal;

import java.io.IOException;
import java.util.Iterator;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

import jakarta.servlet.http.HttpServletResponse;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceWrapper;
import org.apache.sling.api.wrappers.ResourceResolverWrapper;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.apache.sling.testing.mock.sling.servlet.MockSlingJakartaHttpServletRequest;
import org.apache.sling.testing.mock.sling.servlet.MockSlingJakartaHttpServletResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.storednotifications.api.StoredNotifications;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link MarkAllReadServlet}: which notifications it marks, whose, and in how many commits.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class MarkAllReadServletTest
{
    private static final String CALLER = "the-requester";

    private final SlingContext context = new SlingContext();

    private final MarkAllReadServlet servlet = new MarkAllReadServlet();

    private Resource homepage;

    @BeforeEach
    void createTheHomepage()
    {
        this.homepage = this.context.create().resource(StoredNotifications.HOMEPAGE_PATH,
            "sling:resourceType", StoredNotifications.HOMEPAGE_RESOURCE_TYPE);
    }

    @Test
    void marksEveryUnreadNotificationOfTheCallerRead() throws IOException
    {
        final Resource one = this.notification(CALLER + "/aa/bb/cc/one", CALLER, false);
        final Resource two = this.notification(CALLER + "/dd/ee/ff/two", CALLER, false);
        this.notification(CALLER + "/dd/ee/ff/three", CALLER, true);

        final MockSlingJakartaHttpServletResponse response = this.post(this.on(this.sessionOf(CALLER)));

        assertEquals(HttpServletResponse.SC_OK, response.getStatus());
        assertTrue(response.getOutputAsString().contains("\"marked\":2"));
        assertEquals(Boolean.TRUE, isRead(one));
        assertEquals(Boolean.TRUE, isRead(two));
    }

    // An administrator's session can write every folder, so the recipient decides
    @Test
    void leavesAloneWhatIsNotTheCallers() throws IOException
    {
        final Resource someoneElses = this.notification("someone-else/aa/bb/cc/one", "someone-else", false);
        final Resource misfiled = this.notification(CALLER + "/aa/bb/cc/two", "someone-else", false);

        final MockSlingJakartaHttpServletResponse response = this.post(this.on(this.sessionOf(CALLER)));

        assertTrue(response.getOutputAsString().contains("\"marked\":0"));
        assertEquals(Boolean.FALSE, isRead(someoneElses));
        assertEquals(Boolean.FALSE, isRead(misfiled));
    }

    @Test
    void marksNothingForACallerWithNoFolder() throws IOException
    {
        final MockSlingJakartaHttpServletResponse response = this.post(this.on(this.sessionOf(CALLER)));

        assertEquals(HttpServletResponse.SC_OK, response.getStatus());
        assertTrue(response.getOutputAsString().contains("\"marked\":0"));
    }

    @Test
    void commitsNothingWhenNothingIsUnread() throws IOException
    {
        this.notification(CALLER + "/aa/bb/cc/one", CALLER, true);

        final MockSlingJakartaHttpServletResponse response = this.post(this.on(this.failingSessionOf(CALLER)));

        assertEquals(HttpServletResponse.SC_OK, response.getStatus());
    }

    @Test
    void refusesAnAnonymousCaller() throws IOException
    {
        final MockSlingJakartaHttpServletResponse response = this.post(this.on(this.sessionOf(null)));

        assertEquals(HttpServletResponse.SC_FORBIDDEN, response.getStatus());
        assertTrue(response.getOutputAsString().contains("error"));
    }

    // A session that may not write a node gets no ModifiableValueMap
    @Test
    void skipsWhatTheSessionMayNotWrite() throws IOException
    {
        final Resource writable = this.notification(CALLER + "/aa/bb/cc/one", CALLER, false);
        final Resource unwritable = this.notification(CALLER + "/aa/bb/cc/two", CALLER, false);
        final ResourceResolver session = this.sessionOf(CALLER);
        final Resource homepageOfSession = new ResourceWrapper(this.homepage)
        {
            @Override
            public ResourceResolver getResourceResolver()
            {
                return session;
            }

            @Override
            public Resource getChild(final String name)
            {
                return withUnwritable(super.getChild(name), unwritable.getPath());
            }
        };

        final MockSlingJakartaHttpServletResponse response = this.post(homepageOfSession);

        assertTrue(response.getOutputAsString().contains("\"marked\":1"));
        assertEquals(Boolean.TRUE, isRead(writable));
        assertEquals(Boolean.FALSE, isRead(unwritable));
    }

    @Test
    void reportsACommitThatFails() throws IOException
    {
        this.notification(CALLER + "/aa/bb/cc/one", CALLER, false);

        final MockSlingJakartaHttpServletResponse response = this.post(this.on(this.failingSessionOf(CALLER)));

        assertEquals(HttpServletResponse.SC_INTERNAL_SERVER_ERROR, response.getStatus());
        assertTrue(response.getOutputAsString().contains("error"));
    }

    private Resource notification(final String path, final String recipient, final boolean read)
    {
        return this.context.create().resource(StoredNotifications.HOMEPAGE_PATH + "/" + path,
            "sling:resourceType", StoredNotifications.NOTIFICATION_RESOURCE_TYPE,
            StoredNotifications.RECIPIENT_PROPERTY, recipient,
            StoredNotifications.MESSAGE_PROPERTY, "It happened",
            StoredNotifications.READ_PROPERTY, read);
    }

    private static Boolean isRead(final Resource notification)
    {
        return notification.getResourceResolver().getResource(notification.getPath()).getValueMap()
            .get(StoredNotifications.READ_PROPERTY, Boolean.class);
    }

    /** A resolver for the given user. The mock resolver has no user of its own. */
    private ResourceResolver sessionOf(final String userId)
    {
        return new ResourceResolverWrapper(this.context.resourceResolver())
        {
            @Override
            public String getUserID()
            {
                return userId;
            }
        };
    }

    private ResourceResolver failingSessionOf(final String userId)
    {
        return new ResourceResolverWrapper(this.sessionOf(userId))
        {
            @Override
            public void commit() throws PersistenceException
            {
                throw new PersistenceException("the disk is full");
            }
        };
    }

    /** The homepage, as the given session sees it. */
    private Resource on(final ResourceResolver session)
    {
        return new ResourceWrapper(this.homepage)
        {
            @Override
            public ResourceResolver getResourceResolver()
            {
                return session;
            }
        };
    }

    /** The resource and everything below it, except that the one at the given path cannot be written. */
    private static Resource withUnwritable(final Resource resource, final String unwritablePath)
    {
        if (resource == null) {
            return null;
        }
        return new ResourceWrapper(resource)
        {
            @Override
            public <T> T adaptTo(final Class<T> type)
            {
                return type == ModifiableValueMap.class && unwritablePath.equals(getPath()) ? null
                    : super.adaptTo(type);
            }

            @Override
            public Iterable<Resource> getChildren()
            {
                return StreamSupport.stream(super.getChildren().spliterator(), false)
                    .map(child -> withUnwritable(child, unwritablePath))
                    .collect(Collectors.toList());
            }

            @Override
            public Iterator<Resource> listChildren()
            {
                return this.getChildren().iterator();
            }
        };
    }

    private MockSlingJakartaHttpServletResponse post(final Resource target) throws IOException
    {
        final MockSlingJakartaHttpServletRequest request =
            new MockSlingJakartaHttpServletRequest(this.context.resourceResolver(), this.context.bundleContext());
        request.setResource(target);
        final MockSlingJakartaHttpServletResponse response = new MockSlingJakartaHttpServletResponse();
        this.servlet.doPost(request, response);
        return response;
    }
}
