import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { DayPicker } from "react-day-picker"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

function Calendar({
  className,
  classNames,
  ...props
}) {
  const arrow = cn(buttonVariants({ variant: "outline" }), "size-9 p-0 aria-disabled:opacity-30")
  return (
    <DayPicker
      className={cn("w-full", className)}
      classNames={{
        months: "relative flex flex-col sm:flex-row gap-6",
        month: "flex-1 space-y-3",
        month_caption: "flex h-9 items-center justify-center",
        caption_label: "text-sm font-semibold",
        nav: "absolute inset-x-0 top-0 z-10 flex justify-between pointer-events-none [&>*]:pointer-events-auto",
        button_previous: arrow,
        button_next: arrow,
        month_grid: "w-full table-fixed border-collapse",
        weekday: "text-muted-foreground text-xs font-normal pb-2",
        day: "p-0 text-center text-sm",
        day_button: "w-full h-10 rounded-md hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:pointer-events-none",
        today: "font-bold",
        outside: "invisible",
        disabled: "text-muted-foreground/60 [&>button]:line-through",
        selected: "bg-emerald-100",
        range_start: "rounded-l-md [&>button]:bg-emerald-600! [&>button]:text-white",
        range_end: "rounded-r-md [&>button]:bg-emerald-600! [&>button]:text-white",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === "left" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />,
      }}
      {...props} />
  );
}

export { Calendar }
