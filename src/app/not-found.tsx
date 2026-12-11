import { NotFoundState } from "@/components/shared/states";
import { getDictionary } from "@/i18n/get-dictionary";

export default function RootNotFound() {
  const dict = getDictionary("en");

  return (
    <NotFoundState
      code={dict.states.notFoundCode}
      title={dict.states.notFoundTitle}
      description={dict.states.notFoundDesc}
      backHref="/en"
      backLabel={dict.common.backToDevEntry}
    />
  );
}
