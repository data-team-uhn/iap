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
package io.uhndata.iap.categories;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextBuilder;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.testing.InstalledWorkflows;
import io.uhndata.iap.workflows.testing.ShippedWorkflows;
import io.uhndata.iap.workflows.testing.WorkflowPlugins;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Checks the category lifecycle the shipped workflows make up, by asking the engine which one takes each event. Any
 * category is edited, moved, given subcategories and deleted. An open one is retired, and a category retired by itself
 * is reopened while its parent is open.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class CategoryLifecycleTest
{
    private static final String CATEGORY = "cat/Category";

    private static final String RETIRED = "retired";

    private final SlingContext context = new SlingContextBuilder(ResourceResolverType.JCR_OAK)
        .plugin(WorkflowPlugins.ENGINE)
        .build();

    private InstalledWorkflows installed;

    private int categories;

    @BeforeEach
    void setUp() throws IOException, RepositoryException
    {
        this.installed = ShippedWorkflows.of(CategoryLifecycleTest.class).installIn(this.context);
    }

    @Test
    void aTopLevelCategoryIsAddedOnTheHomepage() throws WorkflowException, PersistenceException
    {
        assertEquals("createCategory", this.installed.answering(homepage(), "create"));
    }

    @Test
    void anyCategoryIsDeletedButNotTheHomepage() throws WorkflowException, PersistenceException
    {
        assertNull(this.installed.answering(homepage(), "delete"));
        for (final Resource category : List.of(openCategory(), retiredCategory(), categoryOfARetiredParent())) {
            assertEquals("deleteCategory", this.installed.answering(category, "delete"));
        }
    }

    @Test
    void anyCategoryIsEditedMovedOrGivenSubcategories() throws WorkflowException, PersistenceException
    {
        for (final Resource category : List.of(openCategory(), retiredCategory(), categoryOfARetiredParent())) {
            assertEquals("updateCategory", this.installed.answering(category, "update"));
            assertEquals("moveCategory", this.installed.answering(category, "move"));
            assertEquals("createSubcategory", this.installed.answering(category, "create"));
        }
    }

    @Test
    void anOpenCategoryIsRetired() throws WorkflowException, PersistenceException
    {
        final Resource category = openCategory();

        assertEquals("retireCategory", this.installed.answering(category, "retire"));
        assertNull(this.installed.answering(category, "activate"));
    }

    @Test
    void aRetiredCategoryIsNotRetiredAgain() throws WorkflowException, PersistenceException
    {
        assertNull(this.installed.answering(retiredCategory(), "retire"));
        // Retired through its parent, it is closed already
        assertNull(this.installed.answering(categoryOfARetiredParent(), "retire"));
    }

    @Test
    void aRetiredCategoryIsReopenedWhileItsParentIsOpen() throws WorkflowException, PersistenceException
    {
        assertEquals("reopenCategory", this.installed.answering(retiredCategory(), "activate"));
        assertNull(this.installed.answering(retiredCategoryOfARetiredParent(), "activate"));
        // Retired only through its parent, which reopening the parent undoes
        assertNull(this.installed.answering(categoryOfARetiredParent(), "activate"));
    }

    private Resource homepage() throws PersistenceException
    {
        final Resource homepage = this.context.create().resource("/Categories",
            Map.of("sling:resourceType", "cat/CategoriesHomepage"));
        this.context.resourceResolver().commit();
        return homepage;
    }

    private Resource openCategory() throws PersistenceException
    {
        return category(new String[0], new String[0]);
    }

    private Resource retiredCategory() throws PersistenceException
    {
        return category(new String[] { RETIRED }, new String[0]);
    }

    private Resource categoryOfARetiredParent() throws PersistenceException
    {
        return category(new String[0], new String[] { RETIRED });
    }

    private Resource retiredCategoryOfARetiredParent() throws PersistenceException
    {
        return category(new String[] { RETIRED }, new String[] { RETIRED });
    }

    /**
     * A category with the tags it carries itself and those it inherits, committed so that the engine's own session
     * sees it.
     */
    private Resource category(final String[] tags, final String[] inheritedTags) throws PersistenceException
    {
        final Resource category = this.context.create().resource("/Categories/category" + this.categories++,
            Map.of("sling:resourceType", CATEGORY, "tags", tags, "inheritedTags", inheritedTags));
        this.context.resourceResolver().commit();
        return category;
    }
}
