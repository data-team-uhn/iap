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
package io.uhndata.iap.submissions.models;

import java.util.Calendar;
import java.util.List;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.schemas.models.DossierType;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Dossier}, and for how a {@link Submission} reads the dossier it belongs to. They run on a
 * real repository, which the reverse lookup of a dossier's submissions needs.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DossierTest
{
    private static final String DOSSIER_PATH = "/Dossiers/study";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private Session session;

    private Node dossier;

    @BeforeEach
    void setUp() throws RepositoryException
    {
        this.context.addModelsForClasses(Content.class, Entity.class, Dossier.class, Submission.class,
            DossierType.class);
        this.session = this.context.resourceResolver().adaptTo(Session.class);
        this.session.getRootNode().addNode("Submissions", "nt:unstructured");
        this.dossier = this.session.getRootNode().addNode("Dossiers", "nt:unstructured")
            .addNode("study", "nt:unstructured");
        this.dossier.setProperty("sling:resourceType", Dossier.RESOURCE_TYPE);
        this.dossier.addMixin("mix:referenceable");
        this.session.save();
    }

    @Test
    void adaptsResourceToModel()
    {
        assertNotNull(this.dossierModel());
    }

    @Test
    void saysWhatTypeOfDossierItIs() throws RepositoryException
    {
        final Node study = this.session.getRootNode().addNode("DossierTypes", "nt:unstructured")
            .addNode("study", "nt:unstructured");
        study.setProperty("sling:resourceType", DossierType.RESOURCE_TYPE);
        study.setProperty("label", "Study");
        study.addMixin("mix:referenceable");
        this.dossier.setProperty("dossierType", study);
        this.session.save();

        assertEquals("Study", this.dossierModel().getDossierType().getLabel());
    }

    @Test
    void hasNoTypeUnlessItNamesOne()
    {
        assertNull(this.dossierModel().getDossierType());
    }

    @Test
    void listsItsSubmissionsOldestFirst() throws RepositoryException
    {
        this.submission("renewal", 2027, true);
        this.submission("original", 2026, true);
        this.submission("unrelated", 2025, false);
        this.session.save();

        assertEquals(List.of("/Submissions/original", "/Submissions/renewal"),
            pathsOf(this.dossierModel().getSubmissions()));
    }

    @Test
    void ordersSubmissionsCreatedTogetherByPath() throws RepositoryException
    {
        // The repository happens to return p before a, so only the tie-break by path puts a first
        this.submission("p", 2026, true);
        this.submission("a", 2026, true);
        this.session.save();

        assertEquals(List.of("/Submissions/a", "/Submissions/p"), pathsOf(this.dossierModel().getSubmissions()));
    }

    @Test
    void leavesOutWhatIsNoLongerUnderSubmissions() throws RepositoryException
    {
        this.submission("original", 2026, true);
        // An archived submission keeps its identity, and with it the reference to the dossier
        final Node archived = this.session.getRootNode().addNode("Archive", "nt:unstructured")
            .addNode("withdrawn", "nt:unstructured");
        archived.setProperty("sling:resourceType", Submission.RESOURCE_TYPE);
        archived.setProperty("dossier", this.dossier);
        this.session.save();

        assertEquals(List.of("/Submissions/original"), pathsOf(this.dossierModel().getSubmissions()));
    }

    @Test
    void hasNoSubmissionsWhenNoneReferToIt()
    {
        assertTrue(this.dossierModel().getSubmissions().isEmpty());
    }

    @Test
    void isWhatItsSubmissionsBelongTo() throws RepositoryException
    {
        this.submission("original", 2026, true);
        this.session.save();

        assertEquals(DOSSIER_PATH, this.submissionModel("original").getDossier().getPath());
    }

    @Test
    void sharesItsSubmissionsAsTheirRelatedSubmissions() throws RepositoryException
    {
        this.submission("original", 2026, true);
        this.submission("amendment", 2027, true);
        this.session.save();

        assertEquals(List.of("/Submissions/original", "/Submissions/amendment"),
            pathsOf(this.submissionModel("amendment").getRelatedSubmissions()));
    }

    private Dossier dossierModel()
    {
        return this.context.resourceResolver().getResource(DOSSIER_PATH).adaptTo(Dossier.class);
    }

    private Submission submissionModel(final String name)
    {
        final Resource resource = this.context.resourceResolver().getResource("/Submissions/" + name);
        return resource.adaptTo(Submission.class);
    }

    private void submission(final String name, final int year, final boolean inDossier) throws RepositoryException
    {
        final Node node = this.session.getNode("/Submissions").addNode(name, "nt:unstructured");
        node.setProperty("sling:resourceType", Submission.RESOURCE_TYPE);
        final Calendar created = Calendar.getInstance();
        created.clear();
        created.set(year, Calendar.MARCH, 1);
        node.setProperty("jcr:created", created);
        if (inDossier) {
            node.setProperty("dossier", this.dossier);
        }
    }

    private static List<String> pathsOf(final List<Submission> submissions)
    {
        return submissions.stream().map(Submission::getPath).collect(Collectors.toList());
    }
}
