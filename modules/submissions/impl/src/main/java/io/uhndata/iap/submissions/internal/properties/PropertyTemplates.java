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
package io.uhndata.iap.submissions.internal.properties;

import java.util.LinkedHashMap;
import java.util.Map;

import org.apache.sling.api.resource.Resource;

/**
 * The templates a schema version holds for the properties its submissions derive, in its
 * {@code sch:propertyTemplates} child: each property of that node names a property of the submission, such as
 * {@code title}, and holds the Velocity template that makes it.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class PropertyTemplates
{
    /** The child of a schema version holding the templates. */
    static final String TEMPLATES_NODE = "sch:propertyTemplates";

    private final Resource version;

    /**
     * Reads the templates of a schema version.
     *
     * @param version the schema version's resource
     */
    PropertyTemplates(final Resource version)
    {
        this.version = version;
    }

    /**
     * The templates, by the property each makes.
     *
     * @return the templates in stored order; empty if the version holds none
     */
    Map<String, String> asMap()
    {
        final Map<String, String> templates = new LinkedHashMap<>();
        final Resource node = this.version.getChild(TEMPLATES_NODE);
        if (node != null) {
            // A namespaced property, such as jcr:primaryType, is the node's own and names no submission property
            node.getValueMap().forEach((name, value) -> {
                if (!name.contains(":") && value instanceof final String template) {
                    templates.put(name, template);
                }
            });
        }
        return templates;
    }
}
