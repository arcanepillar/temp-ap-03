import type { ButtonHTMLAttributes } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>

export function Button(props: ButtonProps) {
    return (
        <button
            {...props}
            className={`rounded-xl px-4 py-2 text-sm font-medium border ${props.className ?? ''}`}
        />
    )
}