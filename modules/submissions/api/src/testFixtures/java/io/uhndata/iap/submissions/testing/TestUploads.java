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
package io.uhndata.iap.submissions.testing;

import java.util.HashMap;
import java.util.Map;

import javax.jcr.ItemNotFoundException;
import javax.jcr.Node;
import javax.jcr.Session;

import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.mockito.Mockito;
import org.mockito.invocation.InvocationOnMock;

import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.DocumentVersion;

/**
 * Documents and their uploads for tests that read a model's runs. The resolver's session finds each upload, and
 * anything else {@link #name named}, by its identifier, as a weak reference is followed.
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class TestUploads
{
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private final SlingContext context;

    private final Map<String, String> paths = new HashMap<>();

    private int uploads;

    /**
     * Gives the context's resolver a session that finds what this fixture uploads or names.
     *
     * @param context the test's context
     */
    public TestUploads(final SlingContext context)
    {
        this.context = context;
        context.registerAdapter(ResourceResolver.class, Session.class, Mockito.mock(Session.class, this::answer));
    }

    /**
     * Uploads a new revision into a document, creating the document first if needed.
     *
     * @param documentPath where the document is
     * @return the new revision's identifier
     */
    public String upload(final String documentPath)
    {
        if (this.context.resourceResolver().getResource(documentPath) == null) {
            this.context.create().resource(documentPath, SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        }
        final String identifier = "upload-" + this.uploads;
        final String path = documentPath + "/v" + this.uploads++;
        this.context.create().resource(path, SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
        name(identifier, path);
        return identifier;
    }

    /**
     * Lets the session find a node by its identifier.
     *
     * @param identifier the identifier
     * @param path the node it names
     */
    public void name(final String identifier, final String path)
    {
        this.paths.put(identifier, path);
    }

    private Object answer(final InvocationOnMock call)
        throws ItemNotFoundException
    {
        if (!"getNodeByIdentifier".equals(call.getMethod().getName())) {
            return null;
        }
        final String path = this.paths.get(call.<String>getArgument(0));
        if (path == null) {
            throw new ItemNotFoundException(call.<String>getArgument(0));
        }
        return Mockito.mock(Node.class, node -> "getPath".equals(node.getMethod().getName()) ? path : null);
    }
}
