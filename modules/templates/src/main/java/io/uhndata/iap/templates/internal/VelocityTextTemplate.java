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
package io.uhndata.iap.templates.internal;

import java.io.StringWriter;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import org.apache.velocity.Template;
import org.apache.velocity.VelocityContext;
import org.apache.velocity.app.event.EventCartridge;
import org.apache.velocity.runtime.parser.node.ASTReference;
import org.apache.velocity.runtime.parser.node.Node;

import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplate;

/**
 * A template Velocity parsed, filled in with a fresh context each time.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class VelocityTextTemplate implements TextTemplate
{
    /** What a reference starts with, before its name: the dollar, a quiet mark, and an opening brace. */
    private static final Pattern REFERENCE_START = Pattern.compile("^\\$!?\\{?");

    /** Where a reference's name ends: a call, an index, or a closing brace. */
    private static final Pattern NAME_END = Pattern.compile("[(\\[}].*$");

    private final String name;

    private final Template template;

    private final EventCartridge markupEscaping;

    /**
     * Wraps a parsed template.
     *
     * @param name what to call the template in error messages
     * @param template the parsed template
     * @param markupEscaping escapes every value put in markup, for the engine that parsed the template
     */
    VelocityTextTemplate(final String name, final Template template, final EventCartridge markupEscaping)
    {
        this.name = name;
        this.template = template;
        this.markupEscaping = markupEscaping;
    }

    @Override
    public String render(final Map<String, ?> values)
    {
        return merge(contextOf(values));
    }

    @Override
    public String renderEscapingMarkup(final Map<String, ?> values)
    {
        final VelocityContext context = contextOf(values);
        this.markupEscaping.attachToContext(context);
        return merge(context);
    }

    @Override
    public Set<String> references()
    {
        return referencesUnder((Node) this.template.getData())
            .map(reference -> NAME_END.matcher(REFERENCE_START.matcher(reference.literal()).replaceFirst(""))
                .replaceFirst(""))
            .collect(Collectors.toSet());
    }

    private String merge(final VelocityContext context)
    {
        final StringWriter rendered = new StringWriter();
        try {
            this.template.merge(context, rendered);
        } catch (final RuntimeException e) {
            throw new TemplateException("The " + this.name + " could not be filled in: " + e.getMessage(), e);
        }
        return rendered.toString();
    }

    private static Stream<ASTReference> referencesUnder(final Node node)
    {
        final Stream<ASTReference> own =
            node instanceof final ASTReference reference ? Stream.of(reference) : Stream.empty();
        return Stream.concat(own, IntStream.range(0, node.jjtGetNumChildren())
            .mapToObj(node::jjtGetChild)
            .flatMap(VelocityTextTemplate::referencesUnder));
    }

    // A copy, since a VelocityContext keeps its variables in the map it is given, and #set and #foreach write there
    private static VelocityContext contextOf(final Map<String, ?> values)
    {
        return new VelocityContext(new HashMap<>(values));
    }
}
