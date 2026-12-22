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
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import jakarta.json.Json;
import jakarta.servlet.Servlet;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.jackrabbit.util.Text;
import org.apache.sling.api.SlingJakartaHttpServletRequest;
import org.apache.sling.api.SlingJakartaHttpServletResponse;
import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.servlets.SlingJakartaAllMethodsServlet;
import org.apache.sling.servlets.annotations.SlingServletResourceTypes;
import org.osgi.service.component.annotations.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.storednotifications.api.StoredNotifications;
import io.uhndata.iap.utils.JsonResponses;
import io.uhndata.iap.utils.UserIds;

/**
 * Marks every unread stored notification of the caller as read, in one commit: {@code POST
 * /Notifications.markAllRead.json}. The answer's {@code marked} says how many it marked.
 *
 * <p>
 * It works on the caller's own session, in the caller's own folder, and marks only the notifications whose
 * {@code recipient} is the caller, since an administrator's session can write everybody's. A caller with no folder
 * yet has nothing to mark. An anonymous caller is refused.
 * </p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = { Servlet.class })
@SlingServletResourceTypes(resourceTypes = { StoredNotifications.HOMEPAGE_RESOURCE_TYPE }, methods = { "POST" },
    selectors = { "markAllRead" }, extensions = { "json" })
public class MarkAllReadServlet extends SlingJakartaAllMethodsServlet
{
    private static final long serialVersionUID = 4630871046233620618L;

    private static final Logger LOGGER = LoggerFactory.getLogger(MarkAllReadServlet.class);

    /** The key of the response holding how many notifications were marked read. */
    private static final String MARKED_KEY = "marked";

    @Override
    protected void doPost(final SlingJakartaHttpServletRequest request,
        final SlingJakartaHttpServletResponse response) throws IOException
    {
        final Resource homepage = request.getResource();
        final ResourceResolver resolver = homepage.getResourceResolver();
        final String caller = UserIds.canonical(resolver);
        if (caller == null) {
            JsonResponses.writeError(response, HttpServletResponse.SC_FORBIDDEN,
                "Sign in to mark notifications as read");
            return;
        }
        final Resource folder = homepage.getChild(Text.escapeIllegalJcrChars(caller));
        final List<ModifiableValueMap> unread = folder == null ? List.of() : getUnread(folder, caller);
        try {
            unread.forEach(notification -> notification.put(StoredNotifications.READ_PROPERTY, Boolean.TRUE));
            if (!unread.isEmpty()) {
                resolver.commit();
            }
            JsonResponses.write(response, HttpServletResponse.SC_OK, "ok",
                Json.createObjectBuilder().add(MARKED_KEY, unread.size()));
        } catch (final PersistenceException e) {
            LOGGER.error("Could not mark the notifications of {} as read: {}", caller, e.getMessage(), e);
            ErrorLogger.logError(e,
                ErrorContext.of(MarkAllReadServlet.class, "markAllRead").about(homepage.getPath()).actingFor(caller));
            JsonResponses.writeError(response, HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "Unable to mark as read");
        }
    }

    /**
     * The caller's unread notifications under their folder that their session may write.
     *
     * @param folder the caller's folder of notifications
     * @param caller the caller's canonical user id
     * @return the writable properties of each unread notification addressed to the caller
     */
    private static List<ModifiableValueMap> getUnread(final Resource folder, final String caller)
    {
        return getDescendants(folder)
            .filter(resource -> resource.isResourceType(StoredNotifications.NOTIFICATION_RESOURCE_TYPE))
            .filter(notification -> caller.equals(
                notification.getValueMap().get(StoredNotifications.RECIPIENT_PROPERTY, String.class)))
            .filter(notification -> !notification.getValueMap()
                .get(StoredNotifications.READ_PROPERTY, Boolean.FALSE))
            .map(notification -> notification.adaptTo(ModifiableValueMap.class))
            .filter(Objects::nonNull)
            .collect(Collectors.toList());
    }

    /**
     * Every resource below a resource, at any depth.
     *
     * @param parent where to start
     * @return the descendants, each before its own children
     */
    private static Stream<Resource> getDescendants(final Resource parent)
    {
        return StreamSupport.stream(parent.getChildren().spliterator(), false)
            .flatMap(child -> Stream.concat(Stream.of(child), getDescendants(child)));
    }
}
