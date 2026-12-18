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
package io.uhndata.iap.schemas.models;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.wrappers.ValueMapDecorator;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.SlingObject;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.autodoc.api.AutoDocumentable;
import io.uhndata.iap.autodoc.api.DocumentedItem;
import io.uhndata.iap.conditions.models.Condition;
import io.uhndata.iap.conditions.models.SingleCondition;
import io.uhndata.iap.content.models.Content;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link OptionCatalog}: options from a content path, as labeled leaves or as a
 * documented catalogue.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class OptionCatalogTest
{
    // JCR-backed, so a catalogue's node can say it documents itself
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    @Test
    void isEmptyWhenThePathIsMissing()
    {
        assertTrue(OptionCatalog.read(this.context.resourceResolver(), "/Nowhere").isEmpty());
        assertTrue(OptionCatalog.read(this.context.resourceResolver(), "  ").isEmpty());
        assertTrue(OptionCatalog.read(this.context.resourceResolver(), null).isEmpty());
    }

    @Test
    void readsLabeledLeavesInTreeOrder()
    {
        this.context.create().resource("/Choices/group", Map.of("label", "A grouping"));
        this.context.create().resource("/Choices/group/data", Map.of("label", "Chart review",
            "description", "Reads records\n   already held."));
        this.context.create().resource("/Choices/trial", Map.of("label", "Clinical trial"));

        final List<OfferedOption> options = OptionCatalog.read(this.context.resourceResolver(), "/Choices");

        assertEquals(List.of("/Choices/group/data", "/Choices/trial"),
            options.stream().map(OfferedOption::value).toList(),
            "a node with labeled children is a grouping, not a choice");
        assertEquals("Chart review", options.get(0).label());
        assertEquals("Reads records\n   already held.", options.get(0).description());
        assertEquals("", options.get(1).description());
    }

    // A catalogue is read through its own items, not walked as a folder, so a labeled child it leaves out is not
    // an option
    @Test
    void readsACatalogueThroughItsDocumentedItems()
    {
        this.context.addModelsForClasses(Content.class, Catalog.class, Entry.class);
        this.catalog();
        this.context.create().resource("/Catalog/stray", Map.of("label", "Not an item", "hidden", true));

        assertEquals(List.of(new OfferedOption("other", "other", "")),
            OptionCatalog.read(this.context.resourceResolver(), "/Catalog"));
    }

    @Test
    void readsTheItemsOfACatalogue()
    {
        this.context.addModelsForClasses(Content.class, Catalog.class, Entry.class);
        this.catalog();
        this.context.create().resource("/Catalog/trial", Map.of("sling:resourceType", Entry.RESOURCE_TYPE,
            "label", "Clinical trial", "description", "Tests an intervention."));

        final List<OfferedOption> options = OptionCatalog.read(this.context.resourceResolver(), "/Catalog");

        assertEquals(List.of(new OfferedOption("/Catalog/trial", "Clinical trial", "Tests an intervention."),
            new OfferedOption("other", "other", "")), options,
            "a content item is stored by its path, a name-only item by its name");
    }

    // A path inside a catalogue is read through the catalogue, so an item it leaves out (here a retired one) is
    // left out too
    @Test
    void readsTheLiveItemsOfACatalogueUnderAPathInsideIt()
    {
        this.context.addModelsForClasses(Content.class, Catalog.class, Entry.class);
        this.catalog();
        this.context.create().resource("/Catalog/group", Map.of("sling:resourceType", Entry.RESOURCE_TYPE,
            "label", "Group"));
        this.context.create().resource("/Catalog/group/live", Map.of("sling:resourceType", Entry.RESOURCE_TYPE,
            "label", "Live"));
        this.context.create().resource("/Catalog/group/retired", Map.of("sling:resourceType", Entry.RESOURCE_TYPE,
            "label", "Retired", "hidden", true));
        this.context.create().resource("/Catalog/elsewhere", Map.of("sling:resourceType", Entry.RESOURCE_TYPE,
            "label", "Elsewhere"));
        this.context.create().resource("/Catalog/group2/item", Map.of("sling:resourceType", Entry.RESOURCE_TYPE,
            "label", "Under a longer name"));

        final List<OfferedOption> options = OptionCatalog.read(this.context.resourceResolver(), "/Catalog/group");

        assertEquals(List.of("/Catalog/group/live"), options.stream().map(OfferedOption::value).toList());
    }

    // Sling Models gives any resource the first AutoDocumentable model, so only a node that documents itself is read
    // as a catalogue; any other is walked, as is one with no node or one whose type cannot be read
    @Test
    void walksAPathThatDoesNotDocumentItself() throws RepositoryException
    {
        final ResourceResolver resolver = Mockito.mock(ResourceResolver.class);
        createResource(resolver, "/Bare", null);
        final Node undocumented = Mockito.mock(Node.class);
        withCatalogueModel(createResource(resolver, "/Undocumented", undocumented));
        final Node unreadable = Mockito.mock(Node.class);
        Mockito.when(unreadable.isNodeType(AutoDocumentable.DOCUMENTED_TYPE))
            .thenThrow(new RepositoryException("Type unknown"));
        withCatalogueModel(createResource(resolver, "/Unreadable", unreadable));

        for (final String path : List.of("/Bare", "/Undocumented", "/Unreadable")) {
            assertEquals(List.of(path + "/child"),
                OptionCatalog.read(resolver, path).stream().map(OfferedOption::value).toList());
        }
    }

    // A leaf may say when a submission is offered it; a child that is no condition says nothing
    @Test
    void readsTheConditionALeafHolds()
    {
        this.context.addModelsForClasses(SingleCondition.class);
        this.context.create().resource("/Choices/trial", Map.of("label", "Clinical trial"));
        this.context.create().resource("/Choices/trial/cond:condition", Map.of(
            "sling:resourceType", SingleCondition.RESOURCE_TYPE, "sling:resourceSuperType", Condition.RESOURCE_TYPE));
        this.context.create().resource("/Choices/data", Map.of("label", "Chart review"));
        this.context.create().resource("/Choices/data/cond:condition", Map.of("note", "not a condition"));
        this.context.create().resource("/Choices/registry", Map.of("label", "Registry"));

        final List<OfferedOption> options = OptionCatalog.read(this.context.resourceResolver(), "/Choices");

        assertInstanceOf(SingleCondition.class, options.get(0).condition());
        assertNull(options.get(1).condition());
        assertNull(options.get(2).condition());
    }

    @Test
    void isEmptyWhenThePathHoldsNoLabeledLeaves()
    {
        this.context.create().resource("/Empty", Map.of("title", "Nothing to choose"));
        this.context.create().resource("/Empty/unlabeled", Map.of("label", " "));

        assertTrue(OptionCatalog.read(this.context.resourceResolver(), "/Empty").isEmpty());
    }

    /** The catalogue's node, documenting itself through its type. */
    private void catalog()
    {
        this.context.create().resource("/Catalog", Map.of("jcr:primaryType", AutoDocumentable.DOCUMENTED_TYPE,
            "sling:resourceType", Catalog.RESOURCE_TYPE));
    }

    /** Lets a resource adapt to a catalogue model with one item, as Sling Models would by falling back. */
    private static void withCatalogueModel(final Resource resource)
    {
        final AutoDocumentable model = Mockito.mock(AutoDocumentable.class);
        final DocumentedItem item = Mockito.mock(DocumentedItem.class);
        Mockito.when(item.getName()).thenReturn("documented");
        Mockito.doReturn(List.of(item)).when(model).getDocumentedItems();
        Mockito.when(resource.adaptTo(AutoDocumentable.class)).thenReturn(model);
    }

    /** A resource reading as the given node, or as none, with one labeled child, so walking it gives one option. */
    private static Resource createResource(final ResourceResolver resolver, final String path, final Node node)
    {
        final Resource resource = Mockito.mock(Resource.class);
        final Resource child = Mockito.mock(Resource.class);
        Mockito.when(resolver.getResource(path)).thenReturn(resource);
        Mockito.when(resource.adaptTo(Node.class)).thenReturn(node);
        Mockito.when(resource.getChildren()).thenReturn(List.of(child));
        Mockito.when(child.getPath()).thenReturn(path + "/child");
        Mockito.when(child.getValueMap()).thenReturn(new ValueMapDecorator(Map.of("label", "Walked")));
        return resource;
    }

    /** A catalogue listing its live leaves (hidden stands for retired), then one item that is not content. */
    @Model(adaptables = Resource.class, adapters = AutoDocumentable.class, resourceType = Catalog.RESOURCE_TYPE)
    public static class Catalog implements AutoDocumentable
    {
        static final String RESOURCE_TYPE = "test/Catalog";

        @SlingObject
        private Resource resource;

        @Override
        public String getDocumentationTitle()
        {
            return "Catalog";
        }

        @Override
        public String getDocumentationIntro()
        {
            return null;
        }

        @Override
        public List<? extends DocumentedItem> getDocumentedItems()
        {
            final List<DocumentedItem> items = new ArrayList<>();
            addLeaves(this.resource, items);
            items.add(new DocumentedItem()
            {
                @Override
                public String getName()
                {
                    return "other";
                }

                @Override
                public String getDescription()
                {
                    return null;
                }
            });
            return items;
        }

        private static void addLeaves(final Resource node, final List<DocumentedItem> items)
        {
            node.getChildren().forEach(child -> {
                if (child.getValueMap().get("hidden", false)) {
                    return;
                }
                if (child.hasChildren()) {
                    addLeaves(child, items);
                } else {
                    items.add(child.adaptTo(Entry.class));
                }
            });
        }
    }

    /** A catalogue item that is also content. */
    @Model(adaptables = Resource.class, resourceType = Entry.RESOURCE_TYPE,
        defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
    public static class Entry extends Content implements DocumentedItem
    {
        static final String RESOURCE_TYPE = "test/Entry";

        @Override
        public String getDocumentationLabel()
        {
            return get("label", String.class);
        }

        @Override
        public String getDescription()
        {
            return get("description", String.class);
        }
    }
}
