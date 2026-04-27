# NLP / LLM Interview Questions

## Transformers & Attention
- Explain the Transformer architecture. What are the key components?
- What is self-attention? How is it computed?
- What is multi-head attention and why is it useful?
- What is positional encoding? Why is it needed?
- Compare encoder-only, decoder-only, and encoder-decoder architectures.
- What is the difference between BERT and GPT?
- What is Flash Attention and why is it faster?

## Embeddings
- What is a word embedding? How does Word2Vec work?
- Explain the difference between static and contextual embeddings.
- What is sentence similarity and how do you measure it?
- How do you choose an embedding model for a specific task?
- What is the curse of dimensionality in embedding spaces?

## Large Language Models
- What is the difference between pre-training and fine-tuning?
- What is instruction tuning (RLHF)? Explain RLHF in detail.
- What is LoRA and when would you use it?
- What is quantization in the context of LLMs?
- How does temperature affect LLM generation?
- What is top-p (nucleus) sampling?
- What is a context window and what are its limitations?
- What is the "lost in the middle" problem in LLMs?

## RAG (Retrieval-Augmented Generation)
- What is RAG and why is it preferred over fine-tuning in some cases?
- Describe the end-to-end RAG pipeline.
- What is a vector database? Compare FAISS, Pinecone, and Weaviate.
- How do you chunk documents for RAG?
- What is hybrid search (BM25 + semantic)?
- How do you evaluate RAG quality?
- What is reranking and when do you use it?

## Fine-tuning
- When would you fine-tune vs use RAG vs prompt engineering?
- What is catastrophic forgetting?
- Explain QLoRA.
- How do you prepare a dataset for fine-tuning?

## Prompt Engineering
- What is chain-of-thought prompting?
- What is few-shot prompting?
- What is a system prompt and how does it work?
- How do you prevent prompt injection?

## Evaluation
- How do you evaluate an LLM application?
- What is BLEU, ROUGE, and when are they insufficient?
- What is LLM-as-a-judge evaluation?

## System Design
- Design a production RAG system for a large document corpus.
- How would you build a multi-turn conversational AI assistant?
- Design an LLM evaluation framework.

## Behavioral
- Tell me about an NLP/LLM project you built end-to-end.
- How did you handle hallucinations in a production LLM system?
- Describe how you evaluated and chose an embedding model.
