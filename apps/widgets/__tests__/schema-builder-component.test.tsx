// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SchemaBuilder } from '@/src/client/components/schema-builder/schema-builder';

describe('SchemaBuilder', () => {
    beforeEach(() => {
        vi.stubGlobal('crypto', {
            randomUUID: vi.fn(() => Math.random().toString(36).slice(2)),
        });
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it('opens the field dialog directly and adds a root field', async () => {
        const onChange = vi.fn();

        render(<SchemaBuilder defaultValue={null} onChange={onChange} showVariables={false} />);

        fireEvent.click(screen.getByRole('button', { name: /add field/i }));

        const dialog = await screen.findByRole('dialog', { name: 'Add field' });
        expect(within(dialog).getByLabelText('Type')).toHaveTextContent('Text');

        fireEvent.change(within(dialog).getByLabelText(/label/i), { target: { value: 'Heading' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Add field' }));

        await waitFor(() => {
            expect(onChange).toHaveBeenLastCalledWith([
                {
                    type: 'tab',
                    label: 'Content',
                    sections: [
                        {
                            type: 'section',
                            label: 'Section',
                            settings: [
                                {
                                    type: 'text',
                                    label: 'Heading',
                                    id: 'heading',
                                },
                            ],
                        },
                    ],
                },
            ]);
        });
    });

    it('opens array field adds through the same dialog path', async () => {
        const onChange = vi.fn();

        render(<SchemaBuilder defaultValue={null} onChange={onChange} showVariables={false} />);

        fireEvent.click(screen.getByRole('button', { name: 'Array' }));

        const addFieldTriggers = screen.getAllByRole('button', { name: /add field/i });
        const arrayAddFieldTrigger = addFieldTriggers.at(-1);
        expect(arrayAddFieldTrigger).toBeDefined();

        fireEvent.click(arrayAddFieldTrigger!);

        const dialog = await screen.findByRole('dialog', { name: 'Add field' });
        fireEvent.change(within(dialog).getByLabelText(/label/i), { target: { value: 'Slide Title' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Add field' }));

        await waitFor(() => {
            expect(onChange).toHaveBeenLastCalledWith(expect.arrayContaining([
                expect.objectContaining({
                    type: 'array',
                    id: 'items',
                    schema: [
                        expect.objectContaining({
                            sections: [
                                expect.objectContaining({
                                    settings: [
                                        {
                                            type: 'text',
                                            label: 'Slide Title',
                                            id: 'slide_title',
                                        },
                                    ],
                                }),
                            ],
                        }),
                    ],
                }),
            ]));
        });
    });

    it('adds hidden settings from the visual builder', async () => {
        const onChange = vi.fn();

        render(<SchemaBuilder defaultValue={null} onChange={onChange} showVariables={false} />);

        fireEvent.click(screen.getByRole('button', { name: 'Hidden' }));
        const hiddenIdInput = screen.getByLabelText('ID');
        fireEvent.change(hiddenIdInput, { target: { value: 'tracking_id' } });

        await waitFor(() => {
            expect(onChange).toHaveBeenLastCalledWith(expect.arrayContaining([
                {
                    type: 'hidden',
                    settings: [
                        {
                            id: 'tracking_id',
                            default: '',
                        },
                    ],
                },
            ]));
        });
    });

    it('adds element advanced child inputs through the direct dialog flow', async () => {
        const onChange = vi.fn();

        render(<SchemaBuilder defaultValue={[
            {
                type: 'tab',
                label: 'Content',
                sections: [
                    {
                        type: 'section',
                        label: 'Section',
                        settings: [
                            {
                                type: 'element',
                                label: 'Card',
                                id: 'card',
                                typeMeta: { controls: { advanced: { settings: [] } } },
                            },
                        ],
                    },
                ],
            },
        ]} onChange={onChange} showVariables={false} />);

        fireEvent.click(screen.getByRole('button', { name: 'Edit Card' }));

        const parentDialog = await screen.findByRole('dialog', { name: 'Edit field' });

        const addInputTrigger = within(parentDialog).getByRole('button', { name: /add input/i });
        fireEvent.click(addInputTrigger);

        const dialogs = await screen.findAllByRole('dialog', { name: 'Add field' });
        const childDialog = dialogs[dialogs.length - 1];
        fireEvent.change(within(childDialog).getByLabelText(/label/i), { target: { value: 'Eyebrow' } });
        fireEvent.click(within(childDialog).getByRole('button', { name: 'Add field' }));

        fireEvent.click(within(parentDialog).getByRole('button', { name: 'Save' }));

        await waitFor(() => {
            expect(onChange).toHaveBeenLastCalledWith([
                {
                    type: 'tab',
                    label: 'Content',
                    sections: [
                        {
                            type: 'section',
                            label: 'Section',
                            settings: [
                                {
                                    type: 'element',
                                    label: 'Card',
                                    id: 'card',
                                    typeMeta: {
                                        controls: {
                                            advanced: {
                                                settings: [
                                                    {
                                                        type: 'text',
                                                        label: 'Eyebrow',
                                                        id: 'eyebrow',
                                                    },
                                                ],
                                            },
                                        },
                                    },
                                },
                            ],
                        },
                    ],
                },
            ]);
        });
    });
});
