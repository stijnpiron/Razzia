import ReactMarkdown from "react-markdown"
import remarkBreaks from "remark-breaks"

const DoInstruction = ({ instruction }: { instruction: string }) => (
  <div className="max-h-[40dvh] w-full overflow-y-auto text-center text-lg font-semibold break-words text-white/90 [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-black/30 [&_code]:px-1 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_hr]:my-2 [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:text-left [&_p+p]:mt-3 [&_pre]:overflow-x-auto [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:text-left">
    <ReactMarkdown remarkPlugins={[remarkBreaks]} skipHtml>
      {instruction}
    </ReactMarkdown>
  </div>
)

export default DoInstruction
