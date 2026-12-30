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

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

import javax.jcr.Binary;
import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.commons.codec.digest.DigestUtils;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.utils.NodeTypeRegistry;

/**
 * Finds the authoritative versions whose flow nodes may not be what parsing their diagram now would give. Their
 * diagram was never parsed, changed since its last parse, or was parsed against vocabulary entries that no longer
 * answer the same. Versions are looked for under every homepage of workflow definitions, at any depth.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class StaleVersions
{
    private static final String DATA_PATH = BpmnXmlSyncEditor.BPMN_XML_FILE_NAME + "/"
        + BpmnXmlSyncEditor.JCR_CONTENT_NODE_NAME + "/" + BpmnXmlSyncEditor.JCR_DATA_PROPERTY;

    private static final Logger LOGGER = LoggerFactory.getLogger(StaleVersions.class);

    private final InstalledVocabulary vocabulary;

    /**
     * Judges versions against the vocabulary as one state of Oak holds it.
     *
     * @param root the repository root to read the vocabulary from
     * @param nodeTypes the node types registered in that same state
     */
    StaleVersions(final NodeState root, final NodeTypeRegistry nodeTypes)
    {
        this.vocabulary = new InstalledVocabulary(root, nodeTypes);
    }

    /**
     * The stale versions a session can see. A node that cannot be read is recorded and skipped, with what lies
     * under it.
     *
     * @param session the session to search through
     * @return the paths of the stale versions, possibly none
     * @throws RepositoryException if the root's children cannot be listed
     */
    List<String> in(final Session session) throws RepositoryException
    {
        final List<String> stale = new ArrayList<>();
        for (final NodeIterator children = session.getRootNode().getNodes(); children.hasNext();) {
            collectUnderHomepage(children.nextNode(), stale);
        }
        return stale;
    }

    private void collectUnderHomepage(final Node node, final List<String> stale) throws RepositoryException
    {
        final String path = node.getPath();
        try {
            if (node.hasProperty(BpmnXmlSyncEditor.CHILD_NODE_TYPE_PROPERTY)
                && BpmnXmlSyncEditor.WORKFLOW_DEFINITION_TYPE.equals(
                    node.getProperty(BpmnXmlSyncEditor.CHILD_NODE_TYPE_PROPERTY).getString())) {
                collect(node, stale);
            }
        } catch (final RepositoryException | RuntimeException e) {
            recordSkipped(path, e);
        }
    }

    /**
     * Finds the stale versions under a node, at any depth. A version's own children are not searched.
     *
     * @param node the node to search under
     * @param stale receives the paths of the stale versions
     */
    private void collect(final Node node, final List<String> stale) throws RepositoryException
    {
        for (final NodeIterator children = node.getNodes(); children.hasNext();) {
            final Node child = children.nextNode();
            final String path = child.getPath();
            try {
                if (!child.isNodeType(BpmnXmlSyncEditor.WORKFLOW_VERSION_TYPE)) {
                    collect(child, stale);
                } else if (isStale(child)) {
                    stale.add(path);
                }
            } catch (final RepositoryException | IOException | RuntimeException e) {
                recordSkipped(path, e);
            }
        }
    }

    private static void recordSkipped(final String path, final Exception reason)
    {
        LOGGER.warn("Skipped {} while looking for workflow diagrams that need parsing: {}", path,
            reason.getMessage(), reason);
        ErrorLogger.logError(reason, ErrorContext.of(StaleVersions.class, "findStaleVersions").about(path));
    }

    /**
     * Whether a version has a diagram the editor would parse and its flow nodes may not be what parsing it now would
     * give.
     */
    private boolean isStale(final Node version) throws RepositoryException, IOException
    {
        if (!isAuthoritative(version) || !version.hasProperty(DATA_PATH)) {
            return false;
        }
        final Binary data = version.getProperty(DATA_PATH).getBinary();
        try {
            if (data.getSize() == 0) {
                return false;
            }
            if (!this.vocabulary.stillAnswers(version)) {
                return true;
            }
            try (InputStream contents = data.getStream()) {
                return !DigestUtils.sha256Hex(contents).equals(parsedHash(version));
            }
        } finally {
            data.dispose();
        }
    }

    private static boolean isAuthoritative(final Node version) throws RepositoryException
    {
        return !version.hasProperty(BpmnXmlSyncEditor.BPMN_AUTHORITATIVE_PROPERTY)
            || version.getProperty(BpmnXmlSyncEditor.BPMN_AUTHORITATIVE_PROPERTY).getBoolean();
    }

    private static String parsedHash(final Node version) throws RepositoryException
    {
        return version.hasProperty(BpmnXmlSyncEditor.PARSED_HASH_PROPERTY)
            ? version.getProperty(BpmnXmlSyncEditor.PARSED_HASH_PROPERTY).getString() : null;
    }
}
