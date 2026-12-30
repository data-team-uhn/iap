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

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.workflows.ParseFixture;
import io.uhndata.iap.workflows.ParseResult;
import io.uhndata.iap.workflows.testing.NodeTypesFixture;
import io.uhndata.iap.workflows.testing.VocabularyFixture;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link InstalledVocabulary}: whether it takes a real parse for one that still stands.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class InstalledVocabularyTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final NodeBuilder root = VocabularyFixture.repository();

    @Test
    void letsAParseStandWhileTheVocabularyIsTheSame() throws Exception
    {
        VocabularyFixture.handler(this.root, "AddTag", "iap:addTag");

        assertTrue(installed().stillAnswers(versionParsedNow()));
    }

    @Test
    void doesNotLetAParseStandOnceItsEntryChanges() throws Exception
    {
        final NodeBuilder entry = VocabularyFixture.handler(this.root, "AddTag", "iap:addTag");
        final Node version = versionParsedNow();

        entry.setProperty("jcrProperties", "{\"handler\": \"other\"}");

        assertFalse(installed().stillAnswers(version));
    }

    @Test
    void doesNotLetAParseStandOnceAnEntryArrivesForItsElement() throws Exception
    {
        final Node version = versionParsedNow();

        VocabularyFixture.handler(this.root, "AddTag", "iap:addTag");

        assertFalse(installed().stillAnswers(version));
    }

    private InstalledVocabulary installed()
    {
        final NodeState state = this.root.getNodeState();
        return new InstalledVocabulary(state, NodeTypesFixture.nodeTypesOf(state));
    }

    /** A version recording what parsing one tagging task reads from the vocabulary as it is now. */
    private Node versionParsedNow() throws Exception
    {
        final ParseResult parse = ParseFixture.result(this.root, ParseFixture.serviceTask("one", "<iap:addTag/>"));
        final Node version = rootNode().addNode("version", "nt:unstructured");
        version.setProperty(BpmnXmlSyncEditor.PARSED_ELEMENTS_PROPERTY, lines(parse.elements()));
        version.setProperty(BpmnXmlSyncEditor.PARSED_VOCABULARY_PROPERTY, lines(parse.vocabulary()));
        return version;
    }

    private Node rootNode() throws RepositoryException
    {
        return this.context.resourceResolver().adaptTo(Session.class).getRootNode();
    }

    private static String[] lines(final List<String> values)
    {
        return values.toArray(String[]::new);
    }
}
