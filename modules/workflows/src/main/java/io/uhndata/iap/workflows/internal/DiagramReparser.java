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
package io.uhndata.iap.workflows.internal;

import java.util.List;
import java.util.Map;
import java.util.Objects;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.apache.jackrabbit.oak.spi.state.NodeStore;
import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.utils.NodeTypeRegistries;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.api.WorkflowFailedException;

/**
 * Has the diagrams of all {@link StaleVersions stale versions} parsed again. Each version gets a new
 * {@code revision} and loses the record of its last parse, which makes {@link BpmnXmlSyncEditor} parse its diagram
 * in the same commit.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class DiagramReparser
{
    private static final Logger LOGGER = LoggerFactory.getLogger(DiagramReparser.class);

    private final ResourceResolverFactory resolverFactory;

    private final NodeStore nodeStore;

    private final NodeTypeRegistries nodeTypes;

    /**
     * Constructor.
     *
     * @param resolverFactory opens the workflow engine's service session
     * @param nodeStore Oak's store, where the vocabulary is read as the editor reads it
     * @param nodeTypes gives the node types registered in a state of the store
     */
    DiagramReparser(final ResourceResolverFactory resolverFactory, final NodeStore nodeStore,
        final NodeTypeRegistries nodeTypes)
    {
        this.resolverFactory = resolverFactory;
        this.nodeStore = nodeStore;
        this.nodeTypes = nodeTypes;
    }

    /**
     * Looks for stale versions, and has each parsed again in a commit of its own. A version that cannot be read or
     * committed is recorded, and the others go on.
     *
     * @return how many stale versions were left unparsed, whether their commit failed or the editor skipped them
     * @throws LoginException if the service session cannot be opened
     * @throws RepositoryException if the repository cannot be searched
     */
    int reparseStaleVersions() throws LoginException, RepositoryException
    {
        try (ResourceResolver resolver = this.resolverFactory.getServiceResourceResolver(
            Map.of(ResourceResolverFactory.SUBSERVICE, WorkflowEngineImpl.SUBSERVICE_NAME))) {
            final NodeState root = this.nodeStore.getRoot();
            final List<String> stale = new StaleVersions(root, this.nodeTypes.of(root)).in(sessionOf(resolver));
            int unparsed = 0;
            for (final String path : stale) {
                if (!reparse(resolver, path)) {
                    ++unparsed;
                }
            }
            if (!stale.isEmpty()) {
                LOGGER.info("Asked for {} workflow diagrams to be parsed again, {} were left unparsed", stale.size(),
                    unparsed);
            }
            return unparsed;
        }
    }

    /**
     * Has one version parsed again.
     *
     * @return {@code false} if its commit failed, or the editor skipped it
     */
    private static boolean reparse(final ResourceResolver resolver, final String path)
    {
        try {
            requestParse(resolver, path);
            return !isLeftUnparsed(sessionOf(resolver), path);
        } catch (final WorkflowFailedException | RepositoryException | PersistenceException e) {
            LOGGER.warn("Failed to have the diagram of WorkflowVersion {} parsed again: {}", path, e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(DiagramReparser.class, "reparse").about(path));
            resolver.revert();
            return false;
        }
    }

    /**
     * Gives a version a new revision, and clears the record of its last parse so that the editor parses it, then
     * commits. A checked-in version is checked out for the commit and back in after it, so it stays read-only, and
     * its history records the flow nodes the parse derived.
     *
     * @param resolver the service session
     * @param path the version's path
     * @throws WorkflowFailedException if the revision cannot be stamped, which leaves the change pending
     * @throws RepositoryException if the version cannot be checked out, or its record cannot be cleared, which leaves
     *     the change pending
     * @throws PersistenceException if the commit fails, which leaves the change pending, or the version cannot be
     *     checked back in
     */
    private static void requestParse(final ResourceResolver resolver, final String path)
        throws WorkflowFailedException, RepositoryException, PersistenceException
    {
        final Node version = sessionOf(resolver).getNode(path);
        final String checkedOut = VersioningUtils.checkOut(version);
        try {
            EntityRevision.stamp(resolver, List.of(path));
            // The editor skips a diagram whose hash matches its bytes, as it does when only the vocabulary changed
            version.setProperty(BpmnXmlSyncEditor.PARSED_HASH_PROPERTY, (String) null);
            version.setProperty(BpmnXmlSyncEditor.PARSED_ELEMENTS_PROPERTY, (String[]) null);
            resolver.commit();
        } finally {
            if (checkedOut != null) {
                // A check-in refuses pending changes, which a failed commit leaves behind
                resolver.revert();
                VersioningUtils.checkIn(resolver, checkedOut);
            }
        }
    }

    /**
     * Whether the editor skipped a version given a new revision. A version deleted since was not skipped.
     */
    private static boolean isLeftUnparsed(final Session session, final String path) throws RepositoryException
    {
        // The editor stores the elements of every parse, even one that fails
        return session.nodeExists(path)
            && !session.getNode(path).hasProperty(BpmnXmlSyncEditor.PARSED_ELEMENTS_PROPERTY);
    }

    private static Session sessionOf(final ResourceResolver resolver)
    {
        return Objects.requireNonNull(resolver.adaptTo(Session.class));
    }
}
