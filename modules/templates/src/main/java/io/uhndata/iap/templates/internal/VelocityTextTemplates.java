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

import java.io.StringReader;

import org.apache.commons.text.StringEscapeUtils;
import org.apache.velocity.Template;
import org.apache.velocity.app.event.EventCartridge;
import org.apache.velocity.app.event.ReferenceInsertionEventHandler;
import org.apache.velocity.context.Context;
import org.apache.velocity.runtime.RuntimeConstants;
import org.apache.velocity.runtime.RuntimeInstance;
import org.apache.velocity.runtime.parser.ParseException;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplate;
import io.uhndata.iap.templates.api.TextTemplates;

/**
 * Parses templates with Apache Velocity, in a sandbox.
 *
 * <ul>
 * <li><strong>The only resource loader is an empty in-memory one</strong>, so {@code #include} and {@code #parse}
 * reach nothing on the filesystem or the classpath.</li>
 * <li><strong>{@code SecureUberspector}</strong> stops a template from reflecting beyond its values. It allows
 * {@code $x.getClass().getName()}, and refuses the classloader, the method list and {@code forName}.</li>
 * <li><strong>References are strict</strong>, so a variable that nobody supplied fails the whole template.</li>
 * </ul>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = TextTemplates.class)
public class VelocityTextTemplates implements TextTemplates
{
    /** The engine. It is thread-safe once initialized, so every template shares it. */
    private final RuntimeInstance velocity;

    /** Escapes every value put in markup. A cartridge belongs to one engine, and keeps no state between templates. */
    private final EventCartridge markupEscaping = new EventCartridge();

    /** Configures the engine. */
    public VelocityTextTemplates()
    {
        this.velocity = new RuntimeInstance();
        this.velocity.setProperty(RuntimeConstants.RESOURCE_LOADERS, "string");
        this.velocity.setProperty("resource.loader.string.class",
            "org.apache.velocity.runtime.resource.loader.StringResourceLoader");
        this.velocity.setProperty(RuntimeConstants.UBERSPECT_CLASSNAME,
            "org.apache.velocity.util.introspection.SecureUberspector");
        this.velocity.setProperty(RuntimeConstants.RUNTIME_REFERENCES_STRICT, "true");
        this.velocity.setProperty(RuntimeConstants.RUNTIME_LOG_NAME, VelocityTextTemplates.class.getName());
        this.velocity.init();
        this.markupEscaping.addEventHandler(new EscapeForMarkup());
    }

    @Override
    public TextTemplate parse(final String name, final String text)
    {
        final Template template = new Template();
        template.setName(name);
        template.setRuntimeServices(this.velocity);
        try {
            template.setData(this.velocity.parse(new StringReader(text), template));
        } catch (final ParseException e) {
            throw new TemplateException("The " + name + " does not parse: " + e.getMessage(), e);
        }
        template.initDocument();
        return new VelocityTextTemplate(name, template, this.markupEscaping);
    }

    /**
     * Escapes every value put in markup. It is written here because Velocity's own {@code EscapeHtmlReference} is
     * deprecated in 2.4. It escapes the characters that break markup, {@code & < > " '}, and leaves accented letters
     * alone.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class EscapeForMarkup implements ReferenceInsertionEventHandler
    {
        @Override
        public Object referenceInsert(final Context context, final String reference, final Object value)
        {
            // String.valueOf would write "null"
            return value == null ? null : StringEscapeUtils.escapeXml11(String.valueOf(value));
        }
    }
}
